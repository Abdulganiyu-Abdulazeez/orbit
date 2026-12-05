import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  confirmLocation,
  createLocationSuggestion,
  createReview,
  extractApiError,
  getLocationSuggestions,
  getReviews,
  upvoteLocationSuggestion,
  type Location,
  type LocationEditSuggestion,
  type Review,
} from '../services/api';

interface PlaceDetailsProps {
  place: Location;
  onClose: () => void;
  onPlaceUpdated: () => void;
  onStartNavigation: (place: Location) => void;
}

export const PlaceDetails: React.FC<PlaceDetailsProps> = ({
  place,
  onClose,
  onPlaceUpdated,
  onStartNavigation,
}) => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [suggestions, setSuggestions] = useState<LocationEditSuggestion[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);

  // Review form
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Confirm & Suggest alias/name
  const [confirming, setConfirming] = useState(false);
  const [showSuggestForm, setShowSuggestForm] = useState(false);
  const [suggestedName, setSuggestedName] = useState('');
  const [suggestedAliases, setSuggestedAliases] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [submittingSuggestion, setSubmittingSuggestion] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingReviews(true);
    setReviewsError(null);

    Promise.all([
      getReviews(place.id),
      getLocationSuggestions(place.id).catch(() => [] as LocationEditSuggestion[]),
    ])
      .then(([revData, sugData]) => {
        if (!cancelled) {
          setReviews(revData);
          setSuggestions(sugData);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setReviewsError(extractApiError(err, 'Failed to load reviews.'));
          setReviews([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingReviews(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [place.id]);

  const computedAverage =
    reviews.length > 0
      ? reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length
      : place.average_rating;

  const displayReviewCount = reviews.length > 0 ? reviews.length : place.review_count;

  const handleConfirmAccurate = async () => {
    setConfirming(true);
    try {
      const res = await confirmLocation(place.id);
      toast.success(
        res.already_confirmed
          ? 'You already confirmed this location.'
          : res.location.is_verified
            ? 'Confirmed! This place is now community-verified.'
            : 'Thanks! Accuracy confirmation recorded.'
      );
      onPlaceUpdated();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not confirm location.'));
    } finally {
      setConfirming(false);
    }
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const aliases = suggestedAliases
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    if (!suggestedName.trim() && aliases.length === 0) {
      toast.error('Enter a better local name or at least one alias.');
      return;
    }

    setSubmittingSuggestion(true);
    try {
      const created = await createLocationSuggestion(place.id, {
        suggested_name: suggestedName.trim() || undefined,
        suggested_aliases: aliases,
        note: suggestNote.trim() || undefined,
      });
      setSuggestions((prev) => [created, ...prev]);
      setSuggestedName('');
      setSuggestedAliases('');
      setSuggestNote('');
      setShowSuggestForm(false);
      toast.success(
        created.status === 'approved'
          ? 'Update applied to location!'
          : 'Suggestion submitted for community voting!'
      );
      onPlaceUpdated();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not submit suggestion.'));
    } finally {
      setSubmittingSuggestion(false);
    }
  };

  const handleUpvoteSuggestion = async (suggestionId: number) => {
    try {
      const updated = await upvoteLocationSuggestion(suggestionId);
      setSuggestions((prev) => prev.map((s) => (s.id === suggestionId ? updated : s)));
      if (updated.status === 'approved') {
        toast.success('Community threshold reached — place updated!');
        onPlaceUpdated();
      } else {
        toast.success('Upvoted suggestion');
      }
    } catch (err) {
      toast.error(extractApiError(err, 'Could not upvote suggestion.'));
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) {
      toast.error('Please enter a review comment');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createReview({
        location: place.id,
        rating,
        comment: comment.trim(),
      });
      setReviews((prev) => [created, ...prev]);
      setComment('');
      setRating(5);
      toast.success('Review submitted');
      onPlaceUpdated();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not submit review.'));
    } finally {
      setSubmitting(false);
    }
  };

  const pendingSuggestions = suggestions.filter((s) => s.status === 'pending');

  return (
    <div className="fixed bottom-0 left-0 w-full md:absolute md:top-6 md:left-[22.5rem] md:w-96 md:bottom-auto h-[68vh] md:max-h-[calc(100vh-48px)] glass-effect rounded-t-[32px] md:rounded-2xl overflow-hidden flex flex-col z-[35] shadow-2xl">
      <div className="p-5 border-b border-white/10 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold truncate">{place.name}</h2>
              {place.is_verified && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 font-semibold shrink-0">
                  Verified
                </span>
              )}
            </div>
            {place.official_name && place.official_name !== place.name && (
              <p className="text-[11px] text-white/55 truncate mt-0.5">
                Official: {place.official_name}
              </p>
            )}
            <p className="text-xs text-white/60 mt-1 capitalize">
              {place.type.replace('_', ' ')} • {place.confirmation_count} confirmed •{' '}
              {place.visit_count} visits
            </p>
            {place.aliases.length > 0 && (
              <p className="text-[11px] text-blue-200/80 mt-1">
                Also called: {place.aliases.join(', ')}
              </p>
            )}
            {place.description && (
              <p className="text-xs text-white/75 mt-1.5 leading-relaxed">{place.description}</p>
            )}
            <div className="flex items-center gap-2 mt-2">
              {computedAverage !== null ? (
                <>
                  <span className="text-xs font-bold text-yellow-400">
                    ★ {computedAverage.toFixed(1)}
                  </span>
                  <span className="text-xs text-white/50">
                    ({displayReviewCount} {displayReviewCount === 1 ? 'review' : 'reviews'})
                  </span>
                </>
              ) : (
                <span className="text-xs text-white/50">No reviews yet</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 glass-card rounded-lg flex items-center justify-center hover:bg-white/10 transition-colors shrink-0"
            aria-label="Close location details"
          >
            ✕
          </button>
        </div>

        {/* Primary Action Row */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onStartNavigation(place)}
            className="py-2.5 bg-blue-500 hover:bg-blue-600 rounded-xl text-xs font-bold shadow-lg shadow-blue-500/25 transition-colors"
          >
            Navigate Here
          </button>
          <button
            type="button"
            disabled={confirming || place.user_confirmed}
            onClick={() => void handleConfirmAccurate()}
            className={`py-2.5 rounded-xl text-xs font-semibold transition-colors ${
              place.user_confirmed
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                : 'glass-card hover:bg-white/10 text-white/90'
            }`}
          >
            {place.user_confirmed ? '✓ Confirmed' : confirming ? 'Confirming...' : 'Confirm Accurate'}
          </button>
        </div>
      </div>

      <div className="p-5 flex flex-col gap-4 overflow-y-auto">
        {/* Suggest Name / Local Alias */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowSuggestForm((v) => !v)}
            className="w-full py-2 glass-card hover:bg-white/10 rounded-xl text-xs font-semibold text-blue-200"
          >
            {showSuggestForm ? 'Cancel Suggestion' : '+ Suggest Better Local Name or Alias'}
          </button>

          {showSuggestForm && (
            <form onSubmit={handleSubmitSuggestion} className="glass-card rounded-xl p-3.5 space-y-2.5">
              <input
                type="text"
                value={suggestedName}
                onChange={(e) => setSuggestedName(e.target.value)}
                placeholder="Updated local name (optional)"
                className="w-full h-9 glass-input rounded-lg px-3 text-xs"
              />
              <input
                type="text"
                value={suggestedAliases}
                onChange={(e) => setSuggestedAliases(e.target.value)}
                placeholder="Add local aliases (comma-separated)"
                className="w-full h-9 glass-input rounded-lg px-3 text-xs"
              />
              <input
                type="text"
                value={suggestNote}
                onChange={(e) => setSuggestNote(e.target.value)}
                placeholder="Quick note (optional)"
                className="w-full h-9 glass-input rounded-lg px-3 text-xs"
              />
              <button
                type="submit"
                disabled={submittingSuggestion}
                className="w-full py-2 bg-blue-500 hover:bg-blue-600 rounded-lg text-xs font-bold"
              >
                {submittingSuggestion ? 'Submitting...' : 'Submit Suggestion'}
              </button>
            </form>
          )}

          {pendingSuggestions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                Community Name Suggestions
              </p>
              {pendingSuggestions.map((sug) => (
                <div
                  key={sug.id}
                  className="glass-card rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    {sug.suggested_name && <p className="font-bold truncate">Name: {sug.suggested_name}</p>}
                    {sug.suggested_aliases.length > 0 && (
                      <p className="text-blue-200 truncate">
                        Aliases: {sug.suggested_aliases.join(', ')}
                      </p>
                    )}
                    <p className="text-[10px] text-white/45">by {sug.suggested_by_name}</p>
                  </div>
                  <button
                    type="button"
                    disabled={sug.user_upvoted}
                    onClick={() => void handleUpvoteSuggestion(sug.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      sug.user_upvoted
                        ? 'bg-blue-500/25 text-blue-200'
                        : 'bg-white/10 hover:bg-white/20'
                    }`}
                  >
                    ▲ {sug.upvotes}/3
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Add Review */}
        <form onSubmit={handleSubmitReview} className="glass-card rounded-xl p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white/70">
            Add a Local Tip / Review
          </h3>
          <div className="flex items-center gap-2">
            <label htmlFor="review-rating" className="text-xs text-white/60">
              Rating
            </label>
            <select
              id="review-rating"
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="glass-input rounded-lg px-2.5 py-1 text-xs bg-[#111928]"
            >
              {[5, 4, 3, 2, 1].map((score) => (
                <option key={score} value={score}>
                  {score} / 5
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share helpful landmarks, opening hours, or tips..."
            rows={2}
            className="w-full glass-input rounded-xl p-3 text-xs resize-none"
            required
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 rounded-xl text-xs font-bold transition-colors"
          >
            {submitting ? 'Submitting...' : 'Submit Review'}
          </button>
        </form>

        {/* Reviews list */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold">Community Reviews</h3>
          {loadingReviews ? (
            <p className="text-xs text-white/50">Loading reviews...</p>
          ) : reviewsError ? (
            <p className="text-xs text-red-300">{reviewsError}</p>
          ) : reviews.length > 0 ? (
            <div className="flex flex-col gap-2">
              {reviews.map((review) => (
                <div key={review.id} className="glass-card rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-300 truncate">
                      {review.user_name}
                    </span>
                    <span className="text-xs font-semibold text-yellow-400 shrink-0">
                      ★ {review.rating}
                    </span>
                  </div>
                  <p className="text-xs text-white/80 leading-relaxed">{review.comment}</p>
                  <p className="text-[10px] text-white/40">
                    {new Date(review.created_at).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-white/50">No reviews have been posted yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};
