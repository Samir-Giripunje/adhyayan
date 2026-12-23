// The looks there are. 'code' (design 3) has a place but no views and no sheet yet: it is shown to no one.
export const KNOWN = ['house', 'code'];
export const lookName = (settings) => (KNOWN.includes(settings?.look) ? settings.look : 'house');
