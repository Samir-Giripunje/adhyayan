// The tests of a code task that are not shown before it is handed in, from the course's own files.
export async function fetchHeldOut(item) {
  const [file, key] = (item.tests?.held_out_ref || '').split('#');
  try { const r = await fetch(`atlas/topics/${item.topic}/${file}`, { cache: 'no-cache' }); return r.ok ? (await r.json())[key] || [] : []; } catch { return []; }
}
