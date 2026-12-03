// Generated from app/src/contracts.rs by `VULTS_REGEN=1 cargo test -p vults-app contracts_ts`. Do not edit.
import type { Outfit } from "./view.gen";

/** Who the chat talks through: a CLI, or a provider's API with the user's key (or a local model). */
export type ChatProvider = "claude" | "codex" | "api" | `acp:${string}`;

export type Theme = "light" | "sp-night-paulista" | "sp-night-garoa" | "sp-night-jaragua" | "dark";

export type IslandSpot = "taskbar-center" | "taskbar-status" | "top";

export type ChatAccess = "ask" | "policies" | "full";

export type OpenLinks = "preview" | "system";

export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export type DictationStyle = "verbatim" | "natural" | "polished" | "prompt";

export type DictationOutputLanguage = "en" | "pt-BR" | "es" | "zh";

export type DictationMusic = "lower" | "pause" | "leave";

export type ZecaSpeaks = "now" | "debrief" | "never";

export type Flock = "brazil" | "americas" | "world";

export type Presence = "island" | "panel" | "quiet" | "paused";

export type PriceOverride = { like?: string, input?: number, output?: number, cacheRead?: number, cacheWrite?: number, };

export type ProjectPrefs = { mute?: boolean, pin?: boolean, hide?: boolean, species?: string, };

export type ApiStatus = { ready: boolean, label: string, };

export type AppSettings = { questionAgents: boolean, antigravityApprovals: boolean,
/**
 * The Labs turned on, by key.
 */
labs: { [key in string]: boolean }, dictationKeep: string, dictationSound: boolean, dictationCommands: boolean, dictationCommandMedia: boolean, dictationCommandApps: boolean, dictationCommandOutput: boolean, dictationCleanup: boolean, meetingSummary: boolean, dictationStyle: DictationStyle, dictationWriteIn: DictationOutputLanguage | null, dictationSessionsEnglish: boolean, dictationCommandChat: boolean, dictationCutRepeats: boolean, dictationVocabulary: boolean, dictationProjectVocabulary: boolean, dictationRetryBase: boolean, dictationMusic: DictationMusic, dictationCancelByVoice: boolean, dictationSpokenCode: boolean, dictationMicrophone: string | null, dictationDoubleTap: boolean, dictationSpaceLock: boolean, dictationEscapeCancel: boolean, dictationCaption: boolean, dictationInsert: boolean, dictationInsertAvailable: boolean, dictationWayland: boolean, sounds: boolean, volume: number,
/**
 * Starts with the desktop session (an XDG autostart entry on Linux).
 */
autostart: boolean, foldAfter: number, openOnHover: boolean, monitor: string | null, islandSpot: IslandSpot, nowPlaying: boolean, codexUsage: boolean, claudeUsage: boolean, claudeResets: boolean, priceUpdates: boolean, usageKeepDays: number, priceOverrides: { [key in string]: PriceOverride }, nativeChat: boolean, chatFallback: ChatProvider | null, chatEngine: ChatProvider | null, chatTitles: boolean, chatSettleDays: number | null, chatAccess: ChatAccess, memory: boolean, journalSummary: boolean, localEmbeddings: boolean, memorySuggest: boolean, sleep: boolean, zecaSpeaks: ZecaSpeaks, routines: boolean, zecaSpecies: string, zecaLook: Outfit, flock: Flock, visitors: boolean, presence: Presence, notifications: boolean, quietWhenWatching: boolean, keepAwake: boolean, zeca: boolean,
/**
 * Activity's local history (the island's gear reads it here, without the history itself).
 */
history: boolean, widget: Corner | null, openLinks: OpenLinks,
/**
 * Do not disturb until then (epoch seconds), while it lasts.
 */
dndUntil: number | null,
/**
 * The language chosen, or none to follow the system.
 */
setupDone: boolean, language: string | null, theme: Theme,
/**
 * The language in use (`pt-BR`): the choice, or the system's.
 */
lang: string,
/**
 * Where the settings file and the app's data really are (XDG aware), `~` for $HOME.
 */
settingsPath: string, dataPath: string, };

export type SettingsChange = { labs?: { [key in string]: boolean }, questionAgents?: boolean, antigravityApprovals?: boolean, theme?: Theme, sounds?: boolean, volume?: number, api?: ApiStatus, foldAfter?: number, openOnHover?: boolean, voice?: boolean, zecaSpecies?: string, visitors?: boolean, presence?: Presence, zeca?: boolean, nativeChat?: boolean, chatFallback?: ChatProvider | null, chatEngine?: ChatProvider | null, chatTitles?: boolean, chatSettleDays?: number | null, dictationKeep?: string, dictationSound?: boolean, dictationCommands?: boolean, dictationCommandMedia?: boolean, dictationCommandApps?: boolean, dictationCommandOutput?: boolean, dictationCleanup?: boolean, meetingSummary?: boolean, voiceRealtime?: boolean, voiceConsultation?: boolean, voiceCodexConsultation?: boolean, dictationStyle?: DictationStyle, dictationWriteIn?: DictationOutputLanguage | null, dictationSessionsEnglish?: boolean, dictationCommandChat?: boolean, dictationMusic?: DictationMusic, dictationCancelByVoice?: boolean, dictationSpokenCode?: boolean, dictationCutRepeats?: boolean, dictationRetryBase?: boolean, dictationVocabulary?: boolean, dictationProjectVocabulary?: boolean, dictationMicrophone?: string | null, dictationDoubleTap?: boolean, dictationSpaceLock?: boolean, dictationEscapeCancel?: boolean, dictationCaption?: boolean, dictationInsert?: boolean, chatAccess?: ChatAccess, memory?: boolean, journalSummary?: boolean, localEmbeddings?: boolean, memorySuggest?: boolean, sleep?: boolean, zecaSpeaks?: ZecaSpeaks, routines?: boolean, zecaLook?: Outfit, widget?: Corner | null, openLinks?: OpenLinks, projects?: { [key in string]: ProjectPrefs }, dndUntil?: number | null, language?: string | null, lang?: string, history?: boolean, flock?: Flock, };

export type EventName = "agent-profile-state" | "away" | "chat" | "chat-behind" | "chat-resume" | "chat-sync" | "chat-titled" | "dictation" | "dictation-history" | "dictation-overlay-ready" | "dictation-permission" | "dictation-styles" | "drag" | "file-drop-ready" | "files" | "jump-failed" | "machines" | "media" | "media-audio-cleared" | "meeting-archive-erased" | "memory" | "model-prices" | "monitors" | "nest-full" | "nest-holds" | "nest-open" | "nest-tab" | "open-chat" | "open-island" | "open-now" | "phone" | "place" | "pointer" | "preview-history" | "preview-page" | "preview-refused" | "preview-title" | "routines" | "row-merged" | "settings" | "settings-modal" | "settings-section" | "shortcut" | "shortcut-keys" | "specialist-chat" | "specialist-chat-sync" | "spend-changed" | "text-question" | "update-notice" | "usage" | "view" | "voice-download" | "voice-level" | "voice-partial" | "voice-silence" | "windows-shortcuts";
