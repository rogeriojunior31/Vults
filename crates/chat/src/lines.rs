//! A CLI's stdout read line by line with a cap on each line. `BufReader::lines` keeps a whole
//! line in memory however long it grows: one stream-json line a CLI never ends (or a huge one)
//! would take the app's memory with it.

use tokio::io::{AsyncBufRead, AsyncBufReadExt};

/// The longest line kept. Generous: a line carries one event, and the largest real ones (a tool's
/// whole output, an image read back as base64) stay well under it; past it, the line is a fault.
pub(crate) const MAX_LINE: usize = 16 * 1024 * 1024;

/// Lines of at most `max` bytes. A longer one is read to its end and dropped, never kept whole:
/// every engine's protocol is one JSON message per line, so what follows still reads, and what
/// such a line carries is output to show, not what moves a turn on.
pub(crate) struct Lines<R> {
    reader: R,
    line: Vec<u8>,
    /// The line being read is over the cap: its bytes go until its end.
    dropping: bool,
    max: usize,
}

impl<R> std::fmt::Debug for Lines<R> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Lines")
            .field("held", &self.line.len())
            .finish_non_exhaustive()
    }
}

impl<R: AsyncBufRead + Unpin> Lines<R> {
    pub(crate) fn new(reader: R) -> Self {
        Self::capped(reader, MAX_LINE)
    }

    pub(crate) fn capped(reader: R, max: usize) -> Self {
        Self {
            reader,
            line: Vec::new(),
            dropping: false,
            max,
        }
    }

    /// The next line without its `\n` (or `\r\n`); none at the end. Cancel-safe, as
    /// `tokio::io::Lines::next_line` is: what was read before a cancel stays for the next call.
    pub(crate) async fn next_line(&mut self) -> std::io::Result<Option<String>> {
        loop {
            let buf = self.reader.fill_buf().await?;
            if buf.is_empty() {
                // A last line without its newline still counts, unless it was too long.
                let dropped = std::mem::take(&mut self.dropping);
                if self.line.is_empty() || dropped {
                    self.line.clear();
                    return Ok(None);
                }
                return self.take().map(Some);
            }
            let (part, end) = match buf.iter().position(|b| *b == b'\n') {
                Some(i) => (&buf[..i], Some(i + 1)),
                None => (buf, None),
            };
            if !self.dropping {
                if self.line.len() + part.len() > self.max {
                    self.dropping = true;
                    self.line = Vec::new();
                } else {
                    self.line.extend_from_slice(part);
                }
            }
            let used = end.unwrap_or(buf.len());
            self.reader.consume(used);
            if end.is_some() {
                if std::mem::take(&mut self.dropping) {
                    continue;
                }
                return self.take().map(Some);
            }
        }
    }

    fn take(&mut self) -> std::io::Result<String> {
        let mut line = std::mem::take(&mut self.line);
        if line.last() == Some(&b'\r') {
            line.pop();
        }
        String::from_utf8(line).map_err(|_| {
            std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "stream did not contain valid UTF-8",
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn all(input: &'static [u8], max: usize) -> Vec<String> {
        let mut lines = Lines::capped(tokio::io::BufReader::with_capacity(4, input), max);
        let mut got = Vec::new();
        while let Some(line) = lines.next_line().await.unwrap() {
            got.push(line);
        }
        got
    }

    #[tokio::test]
    async fn a_line_over_the_cap_is_dropped_and_the_next_still_reads() {
        assert_eq!(
            all(b"short\r\n0123456789abcdef\nnext\nlast", 8).await,
            ["short", "next", "last"]
        );
        // Exactly at the cap is kept; a last line over it goes too.
        assert_eq!(all(b"12345678\n123456789", 8).await, ["12345678"]);
        assert_eq!(all(b"", 8).await, Vec::<String>::new());
    }

    #[tokio::test]
    async fn a_line_that_never_ends_holds_no_more_than_the_cap() {
        let (mut tx, rx) = tokio::io::duplex(64);
        let mut lines = Lines::capped(tokio::io::BufReader::new(rx), 1024);
        let feed = tokio::spawn(async move {
            use tokio::io::AsyncWriteExt;
            for _ in 0..1000 {
                tx.write_all(&[b'x'; 1024]).await.unwrap();
            }
            tx.write_all(b"\n{\"ok\":true}\n").await.unwrap();
        });
        assert_eq!(
            lines.next_line().await.unwrap().as_deref(),
            Some(r#"{"ok":true}"#)
        );
        assert!(lines.line.capacity() <= 2048);
        feed.await.unwrap();
    }
}
