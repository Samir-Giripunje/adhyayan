const KEY = 'adhy.dev';

function read() {
  const q = new URLSearchParams(location.search).get('dev');
  try {
    if (q === '1') localStorage.setItem(KEY, '1');
    else if (q === '0') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === '1';
  } catch {
    return q === '1';
  }
}

const dev = read();
export const isDev = () => dev;
