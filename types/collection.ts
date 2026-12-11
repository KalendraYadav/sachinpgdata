export type SubmissionStatus = 'draft' | 'submitted';

export type PgCategory = 'Boys PG' | 'Girls PG' | 'Both (Boys & Girls)';

export type OccupancyType = 'Single Sharing' | 'Double Sharing' | 'Triple Sharing';

export type RentRangeKey =
  | '6000-7000'
  | '7000-8000'
  | '8000-9000'
  | '9000-10000'
  | '10000-11000'
  | 'manual';

export interface RentInfo {
  range: RentRangeKey;
  manualAmount: number | null;
  currency: 'INR';
}

export interface RoomFacilities {
  attachedWashroom: 'Yes' | 'No';
  ac?: 'AC' | 'No AC';
  tableAndChair: 'Available' | 'Not Available';
  bed: 'Available' | 'Not Available';
  almirah: 'Available' | 'Not Available';
  cooler: 'Available' | 'Not Available';
  fan: 'Available' | 'Not Available';
}

export interface RoomMediaItem {
  id: string;
  kind: 'photo' | 'video';
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  durationSec?: number | null;
  uploadedAt: string;
}

export interface RoomMediaWithUrl extends RoomMediaItem {
  url: string | null;
}

export interface PgRoom {
  id: string;
  roomNumber: string;
  occupancy: OccupancyType;
  facilities: RoomFacilities;
  monthlyRent: RentInfo;
  photos: RoomMediaItem[];
  video: RoomMediaItem | null;
  createdAt: string;
  updatedAt: string;
}

export interface PgRoomWithUrls extends Omit<PgRoom, 'photos' | 'video'> {
  photos: RoomMediaWithUrl[];
  video: RoomMediaWithUrl | null;
}

export type LocationSelectionMethod = 'gps' | 'manual';

export interface PgLocation {
  latitude: number | null;
  longitude: number | null;
  formattedAddress: string;
  placeId: string;
  googleMapsUrl: string;
  method: LocationSelectionMethod | null;
  accuracyMeters: number | null;
}

export interface PgSubmission {
  id: string;
  pgName: string;
  pgCategory: PgCategory;
  buildingName: string;
  address: string;
  location: PgLocation;
  commonFacilities: string[];
  buildingPhotos: RoomMediaItem[];
  rooms: PgRoom[];
  status: SubmissionStatus;
  version: number;
  editTokenHash: string;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

export type PublicPgSubmission = Omit<PgSubmission, 'editTokenHash'>;

export interface PublicPgWithUrls extends Omit<PublicPgSubmission, 'buildingPhotos' | 'rooms'> {
  buildingPhotos: RoomMediaWithUrl[];
  rooms: PgRoomWithUrls[];
}

export interface PgCardSummary {
  id: string;
  pgName: string;
  pgCategory: PgCategory | null;
  buildingName: string;
  address: string;
  buildingPhotoCount: number;
  roomCount: number;
  photoCount: number;
  videoCount: number;
  status: SubmissionStatus;
  progressPercent: number;
  updatedAt: string;
  submittedAt: string | null;
}
