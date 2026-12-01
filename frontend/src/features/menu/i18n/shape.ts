/** The same keys as `T`, with any text: lets the English file be checked against the Turkish one at compile time. */
export type MessageShape<T> = { [K in keyof T]: T[K] extends string ? string : MessageShape<T[K]> };

/** Dotted paths to every text of a message tree, for example "states.errors.session.title". */
export type MessagePath<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${MessagePath<T[K]>}`;
}[keyof T & string];
