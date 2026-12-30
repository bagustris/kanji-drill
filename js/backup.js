// The backup file (Settings -> バックアップ): everything the app has stored, as one
// JSON file, and the way back. This file only knows the file format and how to
// replace records safely. Each owner of a localStorage key (ProgressManager,
// SettingsManager) does its own reading, checking and writing, through its
// `backup` object: { key, read(), isValid(record), write(record) -> undo }.

const Backup = (() => {
  const APP = 'kanji-drill';
  const FORMAT = 1;

  function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  // kanji-drill-backup-2026-12-30.json, by the learner's own calendar.
  function fileName(now = new Date()) {
    const two = (n) => String(n).padStart(2, '0');
    return `${APP}-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
  }

  function create(stores, now = new Date()) {
    const data = Object.fromEntries(stores.map((store) => [store.key, store.read()]));
    return JSON.stringify({ app: APP, format: FORMAT, savedAt: now.toISOString(), data });
  }

  // The records of a backup file, by key. Throws an Error with a message for the
  // learner unless the file is a complete backup of this app.
  function parse(text, stores) {
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      throw new Error('ファイルを読めません — This is not a backup file, or it is damaged');
    }
    if (!isRecord(file) || file.app !== APP) {
      throw new Error('漢字ドリルのバックアップではありません — This is not a Kanji Drill backup');
    }
    if (file.format !== FORMAT) {
      throw new Error('このバージョンでは読めません。アプリを更新してください — Made by another version, update the app first');
    }
    const { data } = file;
    if (!isRecord(data) || Object.keys(data).length !== stores.length || !stores.every((store) => store.isValid(data[store.key]))) {
      throw new Error('バックアップの中身がこわれています — The backup is damaged');
    }
    return data;
  }

  // Writes every record of a parsed backup, or none. Returns false, with
  // everything put back, when one doesn't fit in storage.
  function restore(data, stores) {
    const undo = [];
    try {
      stores.forEach((store) => undo.unshift(store.write(data[store.key])));
      return true;
    } catch {
      undo.forEach((putBack) => putBack());
      return false;
    }
  }

  // Replaces one localStorage record and keeps the old one, once, under
  // "<key>.before-restore". Returns a function that undoes it. When the new
  // record doesn't fit, undoes it itself and throws.
  function replaceRecord(key, record) {
    const copyKey = `${key}.before-restore`;
    const old = localStorage.getItem(key);
    const oldCopy = localStorage.getItem(copyKey);
    const undo = () => {
      // The copy goes first, so there is room for what was there before.
      localStorage.removeItem(copyKey);
      if (old === null) localStorage.removeItem(key);
      else localStorage.setItem(key, old);
      if (oldCopy !== null) localStorage.setItem(copyKey, oldCopy);
    };
    try {
      if (old !== null) localStorage.setItem(copyKey, old);
      localStorage.setItem(key, JSON.stringify(record));
    } catch (err) {
      undo();
      throw err;
    }
    return undo;
  }

  return { isRecord, fileName, create, parse, restore, replaceRecord };
})();
