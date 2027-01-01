import '../screens/MyPlaces.css';

// Your own 1 to 5 stars for a private place (My Places, a group trip's
// private stop): filled and empty stars (shape, not color), each a button
// with its own VoiceOver name. Tapping your current rating clears it.
export default function PrivateStars({ name, value, onRate }) {
  return (
    <div className="mp-stars" role="group" aria-label={`Your rating for ${name}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className="mp-star"
          aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
          aria-pressed={value != null && n <= value}
          onClick={() => onRate(value === n ? null : n)}
        >
          {value != null && n <= value ? '★' : '☆'}
        </button>
      ))}
    </div>
  );
}

