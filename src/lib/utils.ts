export { cn } from "cn"

/** An id for something new in a project, such as "overlay-3f2a91bc". */
export const newId = (prefix: string): string => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
