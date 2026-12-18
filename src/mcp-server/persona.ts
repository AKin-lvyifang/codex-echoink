/** Persona files (soul.md and similar) are never valid targets for the standing block. */
export const isPersonaFileName = (name: string) => /(^|[._-])(soul|persona|personality|identity|人格)([._-]|$)/u.test(name.toLowerCase());
