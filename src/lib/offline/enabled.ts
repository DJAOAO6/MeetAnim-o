import "server-only";

/** Interrupteur de secours : OFFLINE_DAY=off retire « Ma journée » de tous les appareils à leur visite suivante. */
export const offlineDayEnabled = () => process.env.OFFLINE_DAY !== "off";
