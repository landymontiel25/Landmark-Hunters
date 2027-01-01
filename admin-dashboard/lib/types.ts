// The Firestore documents the dashboard reads, as written by the main app's
// nightly job (api/_lib/dashboardDocs.js, api/_lib/maprNightly.js).
// Numbers in 0-1 are shares; null means "not measurable yet".

export interface MaprMetric {
  id: string;
  date: string;
  match_rate: number | null;
  skip_rate: number | null;
  repeat_rate: number | null;
  novelty_percentage: number | null;
  stagnation_users: number;
  ncf_model_health: number | null;
  a_b_control_rate: number | null;
  a_b_treatment_rate: number | null;
  a_b_control_n: number;
  a_b_treatment_n: number;
  a_b_p_value: number | null;
  a_b_days: number;
  avgRating?: number | null;
  totals?: { shown: number; users: number; sets: number };
  latency?: { p50Ms: number | null; p99Ms: number | null };
  alerts?: string[];
  distance?: { within1_5km: number | null; within3km: number | null; p50: number | null };
  experiments?: Record<string, MaprExperiment>;
  models?: { ncfTestAccuracyCatalog?: number | null; ncfTestAccuracyRegion?: number | null; ncfV2TestAccuracyCatalog?: number | null; ncfV2TestAccuracyRegion?: number | null; ncfV2Active?: boolean | null };
  mapr_v2_control_ctr?: number | null;
  mapr_v2_treatment_ctr?: number | null;
  mapr_v2_new_user_ctr_gain?: number | null;
  mapr_v2_served_share?: number | null;
  mapr_v2_decision?: string | null;
}

export interface MaprExperiment {
  started: string | null;
  days: number;
  decision: string;
  arms: Record<string, { shown: number; clicked: number; ctr: number | null; users: number }>;
  ctr: { lift: number | null; pValue: number | null; ci: [number, number] | null; significant: boolean };
  // Mapr v2 rollout only (experiments.maprV2).
  servedV2Share?: number | null;
  overall?: MaprArmsGain;
  newUserRatings?: number;
  newUsers?: MaprArmsGain;
  established?: MaprArmsGain;
  byRegion?: Record<string, MaprArmsGain>;
}

export interface MaprArmSummary {
  shown: number;
  users: number;
  ctr: number | null;
  skipRate: number | null;
  visitLoveRate: number | null;
  rated: number;
  avgPickRating: number | null;
  rating4plusShare: number | null;
}

export interface MaprArmsGain {
  control: MaprArmSummary;
  treatment: MaprArmSummary;
  gain: { ctr: number | null; visitLoveRate: number | null; avgPickRating: number | null; rating4plusShare: number | null };
}

export interface GrowthMetric {
  id: string;
  date: string;
  active_users: number;
  // Written from 2026-10; older docs lack it.
  active_users_outside_family?: number;
  new_users: number;
  landmarks_visited: number;
  total_landmarks_visited_cumulative: number;
  repeat_landmark_visits: number;
}

export interface EngagementMetric {
  id: string;
  date: string;
  avg_dwell_time_s: number | null;
  tap_to_visit_rate: number | null;
  skip_rate: number | null;
  rating_distribution: Record<string, number>;
  avg_rating: number | null;
  ratings: number;
}

export interface RetentionCohort {
  id: string;
  cohort_date: string;
  day_0: number;
  day_7: number | null;
  day_30: number | null;
  day_90: number | null;
  retention_7_day: number | null;
  retention_30_day: number | null;
  churn_rate: number | null;
}

export interface AccuracyRow {
  match_rate: number | null;
  skip_rate: number | null;
  repeat_rate: number | null;
  sample_size: number;
}
export interface AccuracyDoc {
  id: string;
  date: string;
  window_days: number;
  categories?: Record<string, AccuracyRow>;
  cities?: Record<string, AccuracyRow>;
}

export interface TasteScore {
  id: string;
  date: string;
  avg_taste_score: number | null;
  users_with_taste_score: number;
}

export type MissStatus = 'pending' | 'resolved' | 'duplicate';
export interface BigMiss {
  id: string;
  landmark_id: string;
  landmark_name: string;
  region: string | null;
  expected_rating: number | null;
  actual_rating: number | null;
  skip_count: number;
  hate_count: number;
  reported_at?: { toMillis?: () => number } | null;
  reviewed?: boolean;
  status?: MissStatus;
  resolution?: string;
}

export interface MaprNCFModel {
  last_trained: number | null;
  last_run: number | null;
  last_action: string | null;
  last_inference_latency_ms: number | null;
  training_loss: number | null;
  validation_accuracy: number | null;
  test_accuracy: number | null;
  model_version: string | null;
  active: boolean;
  active_users: number | null;
  active_threshold: number | null;
  test_accuracy_catalog?: number | null;
  test_accuracy_region?: number | null;
  // Mapr v2 (mapr_models/ncf_v2), null while its rollout is off.
  v2?: {
    last_trained?: number | null;
    last_run: number | null;
    last_action: string | null;
    validation_accuracy: number | null;
    test_accuracy_catalog: number | null;
    test_accuracy_region: number | null;
    model_version: string | null;
    active: boolean;
    stopped_by: string | null;
    best_epoch: number | null;
    train_ms: number | null;
  } | null;
}

export interface MaprSimilarity {
  last_computed: number | null;
  compute_ms: number | null;
  model_size_bytes: number;
  regions: number;
  top_landmark: { region: string; id: string; neighbors: number } | null;
}

export interface AppMetricCard {
  id: string;
  label: string;
  value: string | number | null;
  unit?: string;
  status: 'met' | 'missed' | 'unknown' | 'info';
  goal?: string;
  note?: string;
  n?: number;
  nLabel?: string;
  baseline?: { value: number; unit?: string; label?: string } | null;
  newUsers?: number;
  // Founder and family accounts left out (src/lib/familyAccounts.js).
  activeOutside?: number;
  outside?: { value: number | null; n: number };
  weekly?: { weekEnding: string; active: number; activeOutside?: number; newUsers: number }[];
}
export interface AppMetrics {
  generatedAt: number;
  date: string;
  metrics: AppMetricCard[];
  truncated: string[];
  study?: { series?: { date: string; mapr: number | null; baseline: number | null; users: number }[] };
}

// tip_metrics/{date}: tips by state at the nightly run (Phase 1).
export interface TipMetric {
  date: string;
  live: number;
  held: number;
  hidden: number;
  withdrawn: number;
  removed: number;
  reported_live: number;
  live_places: number;
  helpful_total: number;
  saved_total: number;
  live_by_region: Record<string, number>;
  posted: number;
  impressions: number;
  authors_30d: number;
}

// network_metrics/{date}: follows and the launch area (Phases 2 to 6).
export interface NetworkMetric {
  date: string;
  follows_total: number;
  new_follows: number;
  people_following: number;
  people_followed: number;
  discoverers: number;
  launch_active: number;
  launch_following_discoverer: number;
  launch_follow_rate: number | null;
  // Taste neighbors (written after the rest of the doc, so may be missing).
  neighbors_active?: number;
  neighbors_with_any?: number;
  neighbors_with_high?: number;
  // Community density in the launch area (Phase 3).
  density_active?: number;
  density_live_tips?: number;
  density_tip_places?: number;
  density_discoverers_30d?: number;
  density_median_nearby?: number;
  density_ramp?: number;
  density_gate_days?: number;
  density_gate_open?: boolean;
  // Community picks against Mapr-only picks, last 30 days (Phase 3).
  community_picks_shown_30d?: number;
  community_skip_rate_30d?: number | null;
  community_visit_rate_30d?: number | null;
  mapr_picks_shown_30d?: number;
  mapr_skip_rate_30d?: number | null;
  mapr_visit_rate_30d?: number | null;
  // Influence events and local reputation (Phase 4).
  influence_events?: number;
  influence_new?: number;
  went_7d?: number;
  reputation_finders?: number;
  reputation_levels?: Record<string, number>;
  friend_heavy_finders?: number;
  // Discovery alerts and the loop (Phase 5).
  alerts_nightly?: number;
  alerts_nearby?: number;
  loop_went_finders?: number;
  loop_went_repost_rate?: number | null;
  loop_other_finders?: number;
  loop_other_repost_rate?: number | null;
  // The feed (Phase 6).
  launch_d7_cohort?: number;
  launch_d7_retention?: number | null;
  feed_items_shown_30d?: number;
}

export interface TipQueueRow {
  id: string;
  gen: string | null;
  authorUid: string;
  authorName: string | null;
  landmarkId: string;
  landmarkName: string | null;
  region: string | null;
  text: string;
  tags: string[];
  photoURL: string | null;
  status: 'held' | 'live' | 'withdrawn';
  hidden: boolean;
  reportCount: number;
  heldReasons: string[];
  reports: { reason: string; at: number | null }[];
  createdAt: number | null;
  accountDeleted: boolean;
}

// presence_metrics/{date}: verified visits per day (api/verify-checkin.js).
export interface PresenceMetric {
  date: string;
  checkins: number;
  checked: number;
  verified: number;
  failed: number;
  verified_rate: number | null;
  fail_reasons: Record<string, number>;
}

// A user-added landmark waiting for approval (api/_lib/landmarkModeration.js).
// One reported or held thing in the moderation queue (api/admin-jobs.js
// reports-queue; the app's docs/moderation.md).
export interface ReportQueueRow {
  key: string;
  kind: 'review' | 'photo' | 'place-photo' | 'reply' | 'reply-held' | 'tip' | 'landmark' | 'profile' | 'itinerary';
  targetId: string;
  ownerUid: string | null;
  text: string;
  photoURLs: string[];
  label: string | null;
  landmarkId: string | null;
  region: string | null;
  held: boolean;
  reasons: string[];
  reportCount: number;
  firstAt: number | null;
  lastAt: number | null;
}

export interface LandmarkQueueRow {
  id: string;
  name: string;
  region: string;
  lat: number | null;
  lng: number | null;
  categories: string[];
  summary: string;
  image: string | null;
  createdBy: string | null;
  createdAt: number | null;
  // What the word filter flagged in its name or summary (empty when clean).
  flags?: string[];
}
