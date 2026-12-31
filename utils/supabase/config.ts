export const TRACK_ASSETS_BUCKET = "track-assets";

export type ProfileRole = "listener" | "artist";

export type ProfileRecord = {
  user_id: string;
  role: ProfileRole;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  created_at: string;
  updated_at: string;
};

export type TrackStatus = "draft" | "published" | "blocked";

export type TrackRecord = {
  id: number;
  title: string;
  artist_name: string;
  description: string | null;
  cover_url: string | null;
  audio_url: string;
  audio_version: number;
  duration_ms?: number | null;
  status: TrackStatus;
  created_at: string;
  created_by: string;
  rights_confirmed?: boolean | null;
  rights_confirmed_at?: string | null;
  audio_file_size?: number | null;
  cover_file_size?: number | null;
  audio_mime_type?: string | null;
  cover_mime_type?: string | null;
};

export type TrackRatingRecord = {
  id: number;
  track_id: number;
  user_id: string;
  score: number;
  created_at: string;
  updated_at: string;
};

export type TrackListenRecord = {
  id: number;
  track_id: number;
  user_id: string;
  completed_at: string;
};

export type TrackPlayStatsRecord = {
  track_id: number;
  play_count: number;
  unique_listener_count: number;
};

export type TrackRecommendationScoreRecord = {
  track_id: number;
  average_score: number;
  rating_count: number;
  play_count: number;
  unique_listener_count: number;
  comment_count: number;
  playlist_add_count: number;
  impression_count: number;
  bayesian_quality_score: number;
  engagement_score: number;
  freshness_score: number;
  discovery_boost_score: number;
  exploration_score: number;
  recommendation_score: number;
};

export type TrackCommentStatus = "visible" | "pending" | "hidden";

export type TrackCommentModerationStatus =
  | "not_required"
  | "pending"
  | "approved"
  | "rejected";

export type TrackCommentRecord = {
  id: number;
  track_id: number;
  user_id: string;
  content: string;
  status: TrackCommentStatus;
  moderation_status: TrackCommentModerationStatus;
  moderation_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type PlaylistRecord = {
  id: number;
  user_id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type PlaylistTrackRecord = {
  id: number;
  playlist_id: number;
  track_id: number;
  position: number;
  added_at: string;
};

export type PlaylistTrackWithTrack = PlaylistTrackRecord & {
  tracks: TrackRecord | null;
};
