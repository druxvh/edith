const FILLERS = new Set(["uh", "um", "mhmm", "mm-mm", "uh-uh", "uh-huh", "nuh-uh", "hmm", "er", "erm", "uhm", "ah", "mm", "eh"]);

/** Sounds people make while they think. Safe to cut, because they carry no meaning. */
export const isFillerWord = (word: string): boolean => FILLERS.has(word.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""));
