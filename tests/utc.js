// Imported first by a test file whose results depend on calendar days (the simulator turns study days into dates), so
// the file gives the same answer in any time zone: the goldens were made in UTC, as CI runs.
process.env.TZ = 'UTC';
