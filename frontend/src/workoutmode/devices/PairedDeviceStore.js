/**
 * PairedDeviceStore — remembers devices the user chose to pair, and
 * forgets on request. Persists per-user via the backend API with a
 * localStorage write-through cache so the list is instant on load.
 *
 * Record shape:
 *   { address, name, role, transport: 'webble'|'dircon', addedAt }
 */

const lsKey = (username) => `sgen.workoutmode.devices.${username}`;

export class PairedDeviceStore {
  /**
   * @param {string} username current user (devices are per-account)
   * @param {Object} api axios instance — may be null pre-auth
   */
  constructor(username, api) {
    this.username = username;
    this.api = api;
    this.devices = this.#loadLocal();
  }

  #loadLocal() {
    try {
      return JSON.parse(localStorage.getItem(lsKey(this.username)) || '[]');
    } catch (_) {
      return [];
    }
  }

  #saveLocal() {
    localStorage.setItem(lsKey(this.username), JSON.stringify(this.devices));
  }

  /** Pull the server-side list and merge with local (server wins). */
  async sync() {
    if (!this.api) return;
    try {
      const res = await this.api.get('/workout/devices');
      if (Array.isArray(res.data)) {
        this.devices = res.data;
        // Retire duplicate rows for the same physical device — Chrome
        // mints a new device.id between sessions, leaving stale-address
        // rows behind. Same name + same (or unknown) role = duplicate;
        // keep the newest, delete the rest from the server.
        const byName = new Map();
        for (const d of this.devices) {
          if (!d.name || d.name === 'Unknown') continue;
          const g = byName.get(d.name) || [];
          g.push(d);
          byName.set(d.name, g);
        }
        for (const group of byName.values()) {
          if (group.length < 2) continue;
          group.sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
          for (let i = 1; i < group.length; i++) {
            const s = group[i];
            const dup = group.slice(0, i).some((k) =>
              k.role === s.role || k.role === 'unknown' || s.role === 'unknown');
            if (!dup) continue;
            this.devices = this.devices.filter((d) => d !== s);
            try {
              // Query param, not path — device.id can contain '/',
              // which Tomcat rejects in an encoded path segment.
              await this.api.delete('/workout/devices', { params: { address: s.address } });
            } catch (_) { /* stays until the next sync retries */ }
          }
        }
        this.#saveLocal();
      }
    } catch (_) { /* offline — local list stands */ }
  }

  list() { return this.devices; }

  find(address) { return this.devices.find((d) => d.address === address) || null; }

  async remember(record) {
    // Chrome can mint a new device.id across page loads — retire
    // every row with the same name under an old id (role may have
    // been stored as 'unknown'), so the roster stays one row per
    // physical device.
    const stale = this.devices.filter((d) =>
      d.address !== record.address && d.name === record.name &&
      (d.role === record.role || d.role === 'unknown' || record.role === 'unknown'));
    for (const s of stale) await this.forget(s.address);

    const existing = this.find(record.address);
    if (existing) {
      Object.assign(existing, record);
    } else {
      this.devices.push({ ...record, addedAt: Date.now() });
    }
    this.#saveLocal();
    if (this.api) {
      try { await this.api.post('/workout/devices', record); } catch (_) { /* stays local */ }
    }
  }

  /** Forget a remembered device — the row AND any stale duplicates
   *  under other addresses for the same name (Chrome re-mints
   *  device.id). Returns the addresses that were removed so the
   *  caller can revoke the matching browser grants. */
  async forget(rec) {
    const address = typeof rec === 'string' ? rec : rec.address;
    const name = typeof rec === 'object' ? rec.name : null;
    const doomed = this.devices.filter((d) =>
      d.address === address || (name && name !== 'Unknown' && d.name === name));
    const doomedSet = new Set(doomed);
    this.devices = this.devices.filter((d) => !doomedSet.has(d));
    this.#saveLocal();
    if (this.api) {
      for (const d of doomed) {
        try { await this.api.delete('/workout/devices', { params: { address: d.address } }); } catch (_) { /* stays until next sync */ }
      }
    }
    return doomed.map((d) => d.address);
  }
}
