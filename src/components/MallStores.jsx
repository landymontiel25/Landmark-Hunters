// The stores inside a mall, in the live app (owner, 2026-12-07): the Stores
// section on a mall's page (LandmarkDetail) and the "{n} stores" line on its
// map pin card (MapExplore). Read-only, straight from data/mallStores.js via
// lib/malls.js; a place that isn't a mall, or a mall with no store list,
// shows nothing. Store check-ins stay in the Test tab's mall lab for now.
import { useState } from 'react';
import { mallStoresOf, mallStoresSource } from '../lib/malls';
import { matchesSearch } from '../lib/search';
import { safeHref } from '../lib/safeHref';
import './MallStores.css';

// More stores than this and the list gets a filter field.
const FILTER_AFTER = 12;

// "simon.com" for a source link.
function host(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

const storeCount = (n) => `${n} store${n === 1 ? '' : 's'}`;

export function MallStoresSection({ landmark, regionId }) {
  const [q, setQ] = useState('');
  const stores = mallStoresOf(landmark, regionId);
  if (!stores.length) return null;
  const source = mallStoresSource(regionId || landmark.regionId || landmark.region, landmark.id);
  const shown = q.trim() ? stores.filter((s) => matchesSearch([s.name, ...s.tags].join(' '), q)) : stores;
  return (
    <section className="section mall-stores" id="mall-stores" aria-labelledby="mall-stores-heading">
      {/* The count sits beside the heading, not in it, so the heading reads
          "Stores in Dadeland Mall" and the count "20 stores". */}
      <div className="mall-stores-head">
        <h3 id="mall-stores-heading">Stores in {landmark.name}</h3>
        <p className="mall-stores-count" aria-label={storeCount(stores.length)}>
          {stores.length}
        </p>
      </div>
      {stores.length > FILTER_AFTER && (
        <input
          type="search"
          className="mall-stores-filter"
          placeholder="Find a store"
          aria-label={`Find a store in ${landmark.name}`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      <ul className="mall-stores-list">
        {shown.map((s) => (
          <li key={s.id} className="mall-stores-row">
            <span className="mall-stores-name">{s.name}</span>
            <span className="mall-stores-tags">
              {s.tags.map((t) => (
                <span key={t} className="mall-stores-tag">
                  {t}
                </span>
              ))}
              {s.source && s.source !== source && (
                <a className="fact-source" href={safeHref(s.source)} target="_blank" rel="noreferrer">
                  {host(s.source)}
                </a>
              )}
            </span>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="mall-stores-empty">No stores match "{q.trim()}".</p>}
      {source && (
        <a className="mall-stores-source" href={safeHref(source)} target="_blank" rel="noreferrer">
          Store list from {host(source)}
        </a>
      )}
    </section>
  );
}

// The map pin card's line: how many stores, and a tap opens the list.
export function MallStoresLine({ landmark, regionId, onOpen }) {
  const stores = mallStoresOf(landmark, regionId);
  if (!stores.length) return null;
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm mall-stores-line"
      onClick={onOpen}
    >
      {storeCount(stores.length)} · See all
    </button>
  );
}
