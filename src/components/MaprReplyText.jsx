import DirectionsButton from './DirectionsButton';
import MaprPlaceLink from './MaprPlaceLink';
import { getLandmark } from '../data/regions';
import { isStructured, parseReplyBlocks } from '../lib/maprReplyFormat';
import { placeqStop } from '../lib/maprPlaceLinks';

// Mapr never shows a street address as text: the server turns each one into
// {{address:N}} (the reply's Nth place) or {{addressq:<text>}}. Each shows as
// an "address" link that opens Open in Map / Google Maps / Apple Maps.
// Each place it names is {{place:N}} (owner, 2026-11-24: links, like a web
// answer; 2026-12-29: the name itself, in every list item): the Nth card's
// name, which offers Google Maps and the Landmark Hunters map
// (MaprPlaceLink). A place with no card is {{placeq:<name>|<area>|<region/id>}}
// (the region/id only when it is a catalog place): the same link, with
// Google Maps, and the Landmark Hunters map when it is a catalog place.
const REPLY_TOKEN = /\{\{(?:address(?::(\d+)|q:([^}]*))|place:(\d+)|placeq:([^}]*))\}\}/g;


// One line of a reply with its tokens swapped for links.
export function ReplyText({ text, stops = [], near }) {
  const str = String(text || '');
  if (!str.includes('{{')) return str;
  const out = [];
  let last = 0;
  for (const match of str.matchAll(REPLY_TOKEN)) {
    out.push(str.slice(last, match.index));
    last = match.index + match[0].length;
    if (match[4] != null) {
      const stop = placeqStop(match[4]);
      out.push(stop ? <MaprPlaceLink key={match.index} stop={stop} near={near} /> : '');
      continue;
    }
    if (match[3]) {
      const stop = stops?.[Number(match[3]) - 1];
      out.push(stop?.name ? <MaprPlaceLink key={match.index} stop={stop} near={near} /> : '');
      continue;
    }
    const stop = match[1] ? stops?.[Number(match[1]) - 1] : null;
    const lm = stop && !stop.external ? getLandmark(stop.region, stop.id) : null;
    const lat = stop?.lat ?? lm?.lat;
    const lng = stop?.lng ?? lm?.lng;
    let query = null;
    try {
      query = match[2] ? decodeURIComponent(match[2]) : stop ? [stop.name, stop.address || stop.place].filter(Boolean).join(', ') : null;
    } catch {
      query = match[2] || null;
    }
    if (!stop && !query) {
      out.push('address');
      continue;
    }
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
    out.push(
      <DirectionsButton
        key={match.index}
        name={stop?.name || query}
        lat={hasCoords ? lat : undefined}
        lng={hasCoords ? lng : undefined}
        query={hasCoords ? undefined : query}
        near={near}
        className="chat-address-link"
      >
        address
      </DirectionsButton>
    );
  }
  out.push(str.slice(last));
  return out;
}

// A whole Mapr reply (owner, 2026-12-29): several options as a real
// numbered or bulleted list, a comparison with a heading per thing, and
// anything else as the one paragraph it always was. Only the line shapes in
// src/lib/maprReplyFormat.js count; any other text shows as written.
export default function MaprReplyText({ text, stops = [], near }) {
  const str = String(text || '');
  const blocks = str.includes('\n') || /^\s*(?:#{1,4}|\d{1,2}[.)]|[-*•])\s/.test(str) ? parseReplyBlocks(str) : null;
  if (!blocks || !isStructured(blocks)) {
    return (
      <p className="mapr-reply-p">
        <ReplyText text={str} stops={stops} near={near} />
      </p>
    );
  }
  const line = (t) => <ReplyText text={t} stops={stops} near={near} />;
  return (
    <div className="mapr-reply">
      {blocks.map((b, i) => {
        if (b.type === 'h') return <h4 key={i} className="mapr-reply-h">{line(b.text)}</h4>;
        if (b.type === 'ol' || b.type === 'ul') {
          const List = b.type;
          return (
            <List key={i} className="mapr-reply-list" {...(b.type === 'ol' && b.start !== 1 ? { start: b.start } : {})}>
              {b.items.map((t, j) => (
                <li key={j}>{line(t)}</li>
              ))}
            </List>
          );
        }
        return <p key={i} className="mapr-reply-p">{line(b.text)}</p>;
      })}
    </div>
  );
}
