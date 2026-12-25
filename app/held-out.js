// The tests of a code task that are not shown before it is handed in, from the course's own files.
// [] when the task names none; null when it names some and they could not be read.
export async function fetchHeldOut(item) {
  const [file, key] = (item.tests?.held_out_ref || '').split('#');
  if (!file) return [];
  try { const r = await fetch(`atlas/topics/${item.topic}/${file}`, { cache: 'no-cache' }); const list = r.ok ? (await r.json())[key] : null; return list?.length ? list : null; } catch { return null; }
}
