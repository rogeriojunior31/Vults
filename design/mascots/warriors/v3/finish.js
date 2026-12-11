// Last of the scripts: every warrior's flight becomes the bird and back (transformFly), whichever file
// drew him and in whatever order, then what he asked to do to the finished flight (AFTER_FLY).
for (const war of WARRIORS) {
  const take = UNIQUE[war.name]?.fly ?? clips(ANIM[war.name]).fly;
  let fly = transformFly(war, take.frames, take.land);
  if (AFTER_FLY[war.name]) fly = AFTER_FLY[war.name](fly);
  UNIQUE[war.name] = { ...(UNIQUE[war.name] ?? {}), fly };
}
