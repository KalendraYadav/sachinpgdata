'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, LocateFixed, Loader2, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Alert } from '@/components/ui/misc';
import { GOOGLE_MAPS_API_KEY, isGoogleMapsConfigured } from '@/lib/env';
import type { LocationSelectionMethod, PgLocation } from '@/types/collection';

interface GoogleMapsLatLng {
  lat: () => number;
  lng: () => number;
}
interface GoogleMapInstance {
  setCenter: (pos: { lat: number; lng: number }) => void;
  setZoom: (z: number) => void;
  addListener: (event: string, cb: (ev: { latLng?: GoogleMapsLatLng }) => void) => void;
}
interface GoogleMarkerInstance {
  setPosition: (pos: { lat: number; lng: number }) => void;
  getPosition: () => GoogleMapsLatLng | null;
  addListener: (event: string, cb: () => void) => void;
}
interface GooglePlaceResult {
  geometry?: { location?: GoogleMapsLatLng };
  formatted_address?: string;
  place_id?: string;
}
interface GoogleAutocomplete {
  addListener: (event: string, cb: () => void) => void;
  getPlace: () => GooglePlaceResult;
}
interface GoogleGeocoderResult {
  formatted_address?: string;
  place_id?: string;
}
interface GoogleGlobal {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => GoogleMapInstance;
    Marker: new (opts: Record<string, unknown>) => GoogleMarkerInstance;
    Geocoder: new () => {
      geocode: (
        req: { location: { lat: number; lng: number } },
        cb: (results: GoogleGeocoderResult[] | null, status: string) => void,
      ) => void;
    };
    places: {
      Autocomplete: new (input: HTMLInputElement, opts?: Record<string, unknown>) => GoogleAutocomplete;
    };
  };
}

let mapsScriptPromise: Promise<void> | null = null;
function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No browser window'));
  if ((window as unknown as { google?: GoogleGlobal }).google?.maps?.places) return Promise.resolve();
  if (!mapsScriptPromise) {
    mapsScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        mapsScriptPromise = null;
        reject(new Error('Could not load Google Maps.'));
      };
      document.head.appendChild(script);
    });
  }
  return mapsScriptPromise;
}

interface PendingPin {
  lat: number;
  lng: number;
  formattedAddress: string;
  placeId: string;
  method: LocationSelectionMethod;
  accuracyMeters: number | null;
}

const DEFAULT_MAP_CENTER = { lat: 28.4744, lng: 77.504 };

export function LocationPicker({
  value,
  onChange,
  onAddressDetected,
  onPendingChange,
  manualAddressSlot,
}: {
  value: PgLocation;
  onChange: (next: PgLocation) => void;
  onAddressDetected?: (formattedAddress: string) => void;
  onPendingChange?: (hasPending: boolean) => void;
  manualAddressSlot?: React.ReactNode;
}) {
  const mapsConfigured = isGoogleMapsConfigured();
  const [mode, setMode] = useState<LocationSelectionMethod>(value.method ?? 'gps');
  const [detecting, setDetecting] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [manualMapOpen, setManualMapOpen] = useState(false);
  const [pendingPin, setPendingPin] = useState<PendingPin | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const markerRef = useRef<GoogleMarkerInstance | null>(null);

  useEffect(() => {
    onPendingChange?.(pendingPin !== null);
  }, [pendingPin, onPendingChange]);

  const showInteractiveMap =
    mapsConfigured && ((mode === 'gps' && pendingPin !== null) || (mode === 'manual' && manualMapOpen));

  // Keep map centered when pendingPin coordinates change externally (e.g. fresh GPS detection)
  useEffect(() => {
    if (!showInteractiveMap || !pendingPin) return;
    const pos = { lat: pendingPin.lat, lng: pendingPin.lng };
    mapRef.current?.setCenter(pos);
    mapRef.current?.setZoom(17);
    markerRef.current?.setPosition(pos);
  }, [showInteractiveMap, pendingPin]);

  useEffect(() => {
    if (!showInteractiveMap || !mapContainerRef.current) return;
    let active = true;

    loadGoogleMapsScript(GOOGLE_MAPS_API_KEY)
      .then(() => {
        if (!active || !mapContainerRef.current) return;
        const g = (window as unknown as { google: GoogleGlobal }).google;
        const startPos = pendingPin
          ? { lat: pendingPin.lat, lng: pendingPin.lng }
          : value.latitude !== null && value.longitude !== null
            ? { lat: value.latitude, lng: value.longitude }
            : DEFAULT_MAP_CENTER;

        const map = new g.maps.Map(mapContainerRef.current, {
          center: startPos,
          zoom: pendingPin || value.latitude !== null ? 17 : 12,
          streetViewControl: false,
          mapTypeControl: false,
        });
        const marker = new g.maps.Marker({
          position: startPos,
          map,
          draggable: true,
        });
        const geocoder = new g.maps.Geocoder();

        const reverseGeocode = (lat: number, lng: number, method: LocationSelectionMethod, accuracyMeters: number | null) => {
          const roundedLat = Number(lat.toFixed(6));
          const roundedLng = Number(lng.toFixed(6));
          setPendingPin({
            lat: roundedLat,
            lng: roundedLng,
            formattedAddress: '',
            placeId: '',
            method,
            accuracyMeters,
          });
          geocoder.geocode({ location: { lat: roundedLat, lng: roundedLng } }, (results, status) => {
            if (!active) return;
            const first = status === 'OK' && results?.[0] ? results[0] : null;
            setPendingPin((prev) =>
              prev && prev.lat === roundedLat && prev.lng === roundedLng
                ? {
                    ...prev,
                    formattedAddress: first?.formatted_address ?? '',
                    placeId: first?.place_id ?? '',
                  }
                : prev,
            );
          });
        };

        // Reverse geocode immediately for an initial GPS pin
        if (pendingPin && !pendingPin.formattedAddress) {
          reverseGeocode(pendingPin.lat, pendingPin.lng, pendingPin.method, pendingPin.accuracyMeters);
        }

        map.addListener('click', (ev) => {
          if (!ev.latLng) return;
          const lat = ev.latLng.lat();
          const lng = ev.latLng.lng();
          marker.setPosition({ lat, lng });
          reverseGeocode(lat, lng, mode, mode === 'gps' ? (pendingPin?.accuracyMeters ?? value.accuracyMeters) : null);
        });

        marker.addListener('dragend', () => {
          const pos = marker.getPosition();
          if (!pos) return;
          reverseGeocode(
            pos.lat(),
            pos.lng(),
            mode,
            mode === 'gps' ? (pendingPin?.accuracyMeters ?? value.accuracyMeters) : null,
          );
        });

        if (searchInputRef.current) {
          const ac = new g.maps.places.Autocomplete(searchInputRef.current, {
            fields: ['geometry', 'formatted_address', 'place_id', 'name'],
          });
          ac.addListener('place_changed', () => {
            const place = ac.getPlace();
            const loc = place.geometry?.location;
            if (!loc) return;
            const lat = Number(loc.lat().toFixed(6));
            const lng = Number(loc.lng().toFixed(6));
            map.setCenter({ lat, lng });
            map.setZoom(17);
            marker.setPosition({ lat, lng });
            setPendingPin({
              lat,
              lng,
              formattedAddress: place.formatted_address ?? '',
              placeId: place.place_id ?? '',
              method: 'manual',
              accuracyMeters: null,
            });
          });
        }

        mapRef.current = map;
        markerRef.current = marker;
      })
      .catch((err) => {
        if (active) setMapLoadError(err instanceof Error ? err.message : 'Unable to load Google Maps.');
      });

    return () => {
      active = false;
      mapRef.current = null;
      markerRef.current = null;
    };
    // Intentionally re-init only when showInteractiveMap or mode toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showInteractiveMap, mode]);

  function detectCurrentLocation() {
    setMode('gps');
    setGeoError(null);
    setMapLoadError(null);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGeoError(
        'Location detection requires HTTPS on mobile browsers. Please open the portal over HTTPS or use Enter Location Manually below.',
      );
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoError('This device or browser does not support GPS location detection. Please use Enter Location Manually.');
      return;
    }

    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracyMeters = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null;
        setDetecting(false);
        setPendingPin({
          lat,
          lng,
          formattedAddress: '',
          placeId: '',
          method: 'gps',
          accuracyMeters,
        });
      },
      (err) => {
        setDetecting(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError(
            'Location permission was denied. Allow location access in your browser settings and try again, or choose Enter Location Manually.',
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGeoError(
            'Device location is unavailable (GPS/location services may be turned off). Enable location services or choose Enter Location Manually.',
          );
        } else if (err.code === err.TIMEOUT) {
          setGeoError(
            'Location detection timed out. Move near a window or outdoors and try again, or choose Enter Location Manually.',
          );
        } else {
          setGeoError('Could not detect your current location. Please try again or choose Enter Location Manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }

  function confirmLocation() {
    if (!pendingPin) return;
    const baseUrl = `https://www.google.com/maps/search/?api=1&query=${pendingPin.lat},${pendingPin.lng}`;
    const googleMapsUrl = pendingPin.placeId
      ? `${baseUrl}&query_place_id=${encodeURIComponent(pendingPin.placeId)}`
      : baseUrl;
    onChange({
      latitude: pendingPin.lat,
      longitude: pendingPin.lng,
      formattedAddress: pendingPin.formattedAddress,
      placeId: pendingPin.placeId,
      googleMapsUrl,
      method: pendingPin.method,
      accuracyMeters: pendingPin.method === 'gps' ? pendingPin.accuracyMeters : null,
    });
    if (pendingPin.formattedAddress && onAddressDetected) {
      onAddressDetected(pendingPin.formattedAddress);
    }
    setPendingPin(null);
    setManualMapOpen(false);
  }

  const hasConfirmedCoords = value.latitude !== null && value.longitude !== null && value.method !== null;

  return (
    <section className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4" aria-labelledby="select-location-heading">
      <div>
        <h3 id="select-location-heading" className="text-base font-bold text-neutral-900">
          Select Building Location
        </h3>
        <p className="text-sm text-neutral-600">
          If you are at the PG building right now, detect your GPS location. You can adjust the pin on the map before confirming.
        </p>
      </div>

      {/* Two prominent options */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Button
          type="button"
          onClick={detectCurrentLocation}
          loading={detecting}
          className="min-h-13 justify-start px-4 text-left"
        >
          <LocateFixed className="size-5 shrink-0" aria-hidden />
          <span>
            <span className="block font-bold">Detect My Current Location</span>
            <span className="block text-xs font-normal text-white/90">Recommended when standing at the PG</span>
          </span>
        </Button>

        <Button
          type="button"
          variant={mode === 'manual' ? 'primary' : 'secondary'}
          onClick={() => {
            setMode('manual');
            setGeoError(null);
            if (mapsConfigured) setManualMapOpen(true);
          }}
          className="min-h-13 justify-start px-4 text-left"
        >
          <MapPin className="size-5 shrink-0" aria-hidden />
          <span>
            <span className="block font-bold">Enter Location Manually</span>
            <span className="block text-xs font-normal opacity-80">Search on Google Maps or type address</span>
          </span>
        </Button>
      </div>

      {detecting && (
        <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          <Loader2 className="size-4 animate-spin shrink-0" aria-hidden />
          <span>Detecting device GPS coordinates… please allow location permission if prompted.</span>
        </div>
      )}

      {geoError && (
        <Alert tone="warn" title="Could not detect location automatically">
          <p>{geoError}</p>
          <div className="mt-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-9 px-3 py-1 text-sm"
              onClick={() => {
                setMode('manual');
                setGeoError(null);
                if (mapsConfigured) setManualMapOpen(true);
              }}
            >
              Switch to Enter Location Manually
            </Button>
          </div>
        </Alert>
      )}

      {mapLoadError && <Alert tone="error">{mapLoadError}</Alert>}

      {!mapsConfigured && (pendingPin !== null || mode === 'manual') && (
        <Alert tone="info" title="Interactive Google Map unavailable">
          <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> is not configured, so the interactive map and address lookup cannot load.
          {pendingPin
            ? ' Your real GPS coordinates were still detected below — review and confirm them, or enter the address manually.'
            : ' Please enter the building address manually below.'}
        </Alert>
      )}

      {/* Pending (unconfirmed) GPS or Manual map pin banner */}
      {pendingPin && (
        <div className="space-y-3 rounded-xl border-2 border-brand-600 bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-neutral-900">
                {pendingPin.method === 'gps' ? 'Detected GPS Location (Unconfirmed)' : 'Selected Map Location (Unconfirmed)'}
              </p>
              <p className="text-sm text-neutral-700">
                Coordinates: <span className="font-mono font-semibold">{pendingPin.lat}, {pendingPin.lng}</span>
                {pendingPin.accuracyMeters !== null && ` · GPS accuracy: ±${pendingPin.accuracyMeters} m`}
              </p>
              {pendingPin.formattedAddress && (
                <p className="mt-0.5 text-sm text-neutral-700">Detected address: {pendingPin.formattedAddress}</p>
              )}
            </div>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${pendingPin.lat},${pendingPin.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-brand-700 underline"
            >
              Preview in Google Maps
            </a>
          </div>

          {pendingPin.accuracyMeters !== null && pendingPin.accuracyMeters > 100 && (
            <Alert tone="warn">
              GPS accuracy is ±{pendingPin.accuracyMeters} m. If the pin looks slightly off, drag it to the exact building entrance before confirming.
            </Alert>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPendingPin(null)}>
              Cancel Pin
            </Button>
            <Button type="button" onClick={confirmLocation}>
              <Check className="size-4" aria-hidden />
              Confirm This Location
            </Button>
          </div>
        </div>
      )}

      {/* Single persistent interactive Google Map container (never unmounted when pendingPin changes) */}
      {showInteractiveMap && (
        <div className="space-y-2 rounded-xl border border-neutral-200 bg-white p-3.5">
          {mode === 'manual' && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-neutral-400" aria-hidden />
              <Input
                ref={searchInputRef}
                type="text"
                placeholder="Search for PG building or address on Google Maps…"
                className="pl-9"
                aria-label="Search building or address on Google Maps"
              />
            </div>
          )}
          <div ref={mapContainerRef} className="h-72 w-full rounded-lg border border-neutral-200 bg-neutral-100" />
          <p className="text-xs text-neutral-600">
            {mode === 'manual'
              ? 'Search above, tap on the map, or drag the red marker, then click Confirm This Location.'
              : 'Drag the red marker or tap anywhere on the map to adjust the exact building location, then click Confirm This Location.'}
          </p>
        </div>
      )}

      {/* Confirmed location summary */}
      {hasConfirmedCoords && !pendingPin && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-950">
          <p className="font-semibold">
            Confirmed Building Location ({value.method === 'gps' ? 'Detected via GPS' : 'Selected Manually'})
          </p>
          <p className="mt-0.5 font-mono text-xs">
            {value.latitude}, {value.longitude}
            {value.accuracyMeters !== null ? ` (±${value.accuracyMeters} m accuracy)` : ''}
          </p>
          {value.formattedAddress && <p className="mt-1">{value.formattedAddress}</p>}
          {value.googleMapsUrl && (
            <a
              href={value.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block font-medium text-green-900 underline"
            >
              Open confirmed pin in Google Maps
            </a>
          )}
        </div>
      )}

      {/* Manual address & optional map link fallback */}
      {(mode === 'manual' || !hasConfirmedCoords || Boolean(value.formattedAddress)) && manualAddressSlot}

      {mode === 'manual' && (
        <Field
          label="Google Maps Link (optional)"
          htmlFor="google_maps_url"
          hint="If not using the map above, open Google Maps → Share → Copy link and paste it here."
        >
          <Input
            id="google_maps_url"
            type="url"
            inputMode="url"
            placeholder="https://maps.app.goo.gl/..."
            value={value.googleMapsUrl}
            onChange={(e) =>
              onChange({
                ...value,
                googleMapsUrl: e.target.value,
                method: value.method ?? 'manual',
              })
            }
          />
        </Field>
      )}
    </section>
  );
}
