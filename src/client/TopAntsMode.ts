/** Compile-time switch: upstream builds/tests retain their existing behaviour. */
export function isTopAntsOffline(): boolean {
  return process.env.TOPANTS_OFFLINE === "true";
}
