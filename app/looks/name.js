// The looks there are: 'house' (design 5, "light at night") and 'code' (design 3, "the program made visible").
export const KNOWN = ['house', 'code'];
export const lookName = (settings) => (KNOWN.includes(settings?.look) ? settings.look : 'house');
