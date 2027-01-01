import { Link, useLocation, useNavigate } from 'react-router-dom';
import { goBack } from '../lib/goBack';
import { useAuth } from '../lib/AuthContext';
import { usePrivatePlaces } from '../lib/usePrivatePlaces';
import PrivatePlaceForm from '../components/PrivatePlaceForm';
import './MyPlaces.css';

// Add a landmark (2027-01-01): a place of your own, saved to My Places.
// It is private: only you see it unless you share it, it earns no points,
// and it never becomes a public landmark (nothing here writes
// custom_landmarks or checkins; places people added before this still
// show, read through lib/customLandmarks.js). The Map's long press and its
// placed pin hand over the spot as location.state { lat, lng }; without
// one, you place the pin on the small map, use your location or find an
// address. After saving: My Places, on that place.
export default function AddLandmark() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { uid, places } = usePrivatePlaces();
  const lat = location.state?.lat;
  const lng = location.state?.lng;
  const initialPin = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;

  return (
    <div className="mp-screen">
      <button type="button" className="btn btn-ghost btn-sm back-sticky" onClick={() => goBack(navigate, location)} style={{ marginBottom: 16 }}>
        {'← Back'}
      </button>
      <p className="nl-label">Private</p>
      <h1 className="screen-title">Add a landmark</h1>
      <p className="screen-subtitle">
        It goes in My Places. Only you can see it unless you share it, and it doesn't earn points.
      </p>
      {user && uid ? (
        <PrivatePlaceForm
          uid={uid}
          mode="create"
          initialPin={initialPin}
          existing={places}
          onSaved={({ id }) => navigate('/my-places', { replace: true, state: { focusId: id } })}
          onCancel={() => goBack(navigate, location)}
        />
      ) : (
        <p className="screen-subtitle">
          <Link to="/profile">Sign in</Link> to add your own places.
        </p>
      )}
    </div>
  );
}
