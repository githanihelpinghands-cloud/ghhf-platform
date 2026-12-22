import { readFileSync } from "node:fs";

export const foundationName = "Githanii Helping Hands Foundation";
const officialLogo = new URL("../../branding/GHHF_OFFICIAL_LOGO.png",import.meta.url);
export const foundationLogo = `data:image/png;base64,${readFileSync(officialLogo).toString("base64")}`;
