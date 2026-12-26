import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";
import { loadFont as loadArchivoBlack } from "@remotion/google-fonts/ArchivoBlack";
import { loadFont as loadBarlow } from "@remotion/google-fonts/Barlow";
import { loadFont as loadBarlowCondensed } from "@remotion/google-fonts/BarlowCondensed";
import { loadFont as loadBricolage } from "@remotion/google-fonts/BricolageGrotesque";
import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";
import { loadFont as loadInterTight } from "@remotion/google-fonts/InterTight";
import { loadFont as loadInstrumentSerif } from "@remotion/google-fonts/InstrumentSerif";
import { loadFont as loadNewsreader } from "@remotion/google-fonts/Newsreader";
import { loadFont as loadOutfit } from "@remotion/google-fonts/Outfit";
import { loadFont as loadPlusJakartaSans } from "@remotion/google-fonts/PlusJakartaSans";

/**
 * Registers every preset font through Remotion, so the player and the MP4 renderer
 * both wait for the same files. Import this module once per composition.
 */
const subsets: ["latin"] = ["latin"];

loadNewsreader("normal", { weights: ["400", "500"], subsets });
loadNewsreader("italic", { weights: ["500"], subsets });
loadGeist("normal", { weights: ["400", "500", "600", "700"], subsets });
loadInstrumentSerif("normal", { weights: ["400"], subsets });
loadInstrumentSerif("italic", { weights: ["400"], subsets });
loadGeistMono("normal", { weights: ["400", "500"], subsets });
loadPlusJakartaSans("normal", { weights: ["500", "700", "800"], subsets });
loadArchivoBlack("normal", { weights: ["400"], subsets });
loadArchivo("normal", { weights: ["600", "700"], subsets });
loadAnton("normal", { weights: ["400"], subsets });
loadInterTight("normal", { weights: ["500", "700"], subsets });
loadBarlowCondensed("normal", { weights: ["700"], subsets });
loadBarlow("normal", { weights: ["500", "700"], subsets });
loadBricolage("normal", { weights: ["700"], subsets });
loadOutfit("normal", { weights: ["400", "700"], subsets });
