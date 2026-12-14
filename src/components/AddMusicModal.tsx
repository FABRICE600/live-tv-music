import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  X,
  Plus,
  Search,
  Link2,
  Upload,
  Play,
  Check,
  Music2,
  Loader2,
  ListPlus,
  Trash2,
} from 'lucide-react';
import type { MusicTrack, UserPlaylist } from '../types/music';
import { formatDuration } from '../utils/formatters';
import { CoverArtwork } from './CoverArtwork';

type AddMusicTab = 'search' | 'link' | 'upload';

const GENRE_OPTIONS = [
  'Afropop',
  'Afrobeats',
  'Amapiano',
  'Gakondo',
  'Gospel',
  'Electronic',
  'Ambient',
  'Jazz',
  'R&B',
  'Hip-Hop',
  'Acoustic',
  'Classical',
  'Pop',
  'Rock',
  'World',
];

const QUICK_SEARCH_CHIPS = [
  'Bruce Melodie',
  'Meddy Rwanda',
  'Afrobeats 2025',
  'Acoustic Chill',
  'Electronic Ambient',
];

const DEFAULT_CUSTOM_COVER = '/src/assets/images/cover_electronic_sessions_1794641732983.jpg';

interface StagedLocalFile {
  id: string;
  file: File;
  objectUrl: string;
  title: string;
  artist: string;
  genre: string;
  durationSec: number;
}

interface AddMusicModalProps {
  open: boolean;
  onClose: () => void;
  userPlaylists: UserPlaylist[];
  defaultPlaylistId?: string | null;
  addedTrackIds: Set<string>;
  onAddTrack: (track: MusicTrack, options?: { playlistId?: string; playNow?: boolean }) => void;
  onCreatePlaylist?: (name: string) => void;
}

function parseFilenameMetadata(filename: string): { title: string; artist: string } {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const parts = base.split(' - ').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return {
      artist: parts[0].slice(0, 110),
      title: parts.slice(1).join(' - ').slice(0, 150),
    };
  }
  return {
    title: (base || 'Uploaded Track').slice(0, 150),
    artist: 'Local Upload',
  };
}

function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
    };
    audio.onloadedmetadata = () => {
      const d = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      cleanup();
      resolve(Math.max(0, d));
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

export function AddMusicModal({
  open,
  onClose,
  userPlaylists,
  defaultPlaylistId,
  addedTrackIds,
  onAddTrack,
}: AddMusicModalProps) {
  const [activeTab, setActiveTab] = useState<AddMusicTab>('search');
  const [targetPlaylistId, setTargetPlaylistId] = useState<string>(defaultPlaylistId || '');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Search tab state
  const [searchQuery, setSearchQuery] = useState('Rwanda Afropop');
  const [searchResults, setSearchResults] = useState<MusicTrack[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Link / URL tab state
  const [linkUrl, setLinkUrl] = useState('');
  const [resolvingLink, setResolvingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [resolvedDraft, setResolvedDraft] = useState<MusicTrack | null>(null);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkArtist, setLinkArtist] = useState('');
  const [linkGenre, setLinkGenre] = useState('Afropop');
  const [linkCountry, setLinkCountry] = useState('Rwanda');
  const [linkCoverUrl, setLinkCoverUrl] = useState('');

  // Upload file tab state
  const [stagedFiles, setStagedFiles] = useState<StagedLocalFile[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTargetPlaylistId(defaultPlaylistId || '');
      setStatusMessage(null);
    }
  }, [open, defaultPlaylistId]);

  const runSearch = async (q: string) => {
    setSearchLoading(true);
    try {
      const params = new URLSearchParams({
        q: q.trim() || 'Afropop',
        limit: '16',
      });
      const res = await fetch(`/api/music/search?${params.toString()}`);
      const data = await res.json();
      setSearchResults(Array.isArray(data.tracks) ? data.tracks : []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  useEffect(() => {
    if (open && activeTab === 'search' && searchResults.length === 0) {
      void runSearch(searchQuery);
    }
  }, [open, activeTab]);

  if (!open) return null;

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(searchQuery);
  };

  const handleResolveLink = async () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      setLinkError('Paste a YouTube, Spotify, or direct MP3/audio link first.');
      return;
    }
    setLinkError(null);
    setResolvingLink(true);
    try {
      const res = await fetch(`/api/music/resolve-link?url=${encodeURIComponent(trimmed)}`);
      const data = await res.json();
      if (!res.ok || !data.track) {
        setLinkError(data.error || 'Could not resolve that music link.');
        setResolvedDraft(null);
        return;
      }
      const track = data.track as MusicTrack;
      setResolvedDraft(track);
      setLinkTitle(track.title);
      setLinkArtist(track.artist);
      setLinkGenre(GENRE_OPTIONS.includes(track.genre) ? track.genre : 'Pop');
      setLinkCountry(track.country || 'Global');
      setLinkCoverUrl(track.coverUrl || '');
    } catch {
      setLinkError('Network error while resolving link. You can still fill details below.');
    } finally {
      setResolvingLink(false);
    }
  };

  const handleAddLinkTrack = (playNow: boolean) => {
    const trimmedUrl = linkUrl.trim();
    if (!trimmedUrl && !resolvedDraft) {
      setLinkError('Please enter a music URL first.');
      return;
    }
    if (!linkTitle.trim()) {
      setLinkError('Enter a track title before adding.');
      return;
    }

    const baseTrack: MusicTrack = resolvedDraft
      ? {
          ...resolvedDraft,
          title: linkTitle.trim().slice(0, 150),
          artist: (linkArtist.trim() || 'Independent Artist').slice(0, 110),
          genre: linkGenre,
          country: linkCountry.trim() || 'Global',
          coverUrl: linkCoverUrl.trim() || resolvedDraft.coverUrl || DEFAULT_CUSTOM_COVER,
        }
      : {
          id: `custom-url-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          title: linkTitle.trim().slice(0, 150),
          artist: (linkArtist.trim() || 'Independent Artist').slice(0, 110),
          genre: linkGenre,
          country: linkCountry.trim() || 'Global',
          durationSec: 210,
          audioUrl: `/api/music/stream?url=${encodeURIComponent(trimmedUrl)}`,
          coverUrl: linkCoverUrl.trim() || DEFAULT_CUSTOM_COVER,
          year: String(new Date().getFullYear()),
          license: 'Custom Direct Audio',
          sourceLabel: 'Custom Audio URL',
          isPreview: false,
          storeLinks: [],
        };

    onAddTrack(baseTrack, {
      playlistId: targetPlaylistId || undefined,
      playNow,
    });
    flashStatus(`Added "${baseTrack.title}" to your music library`);
    setLinkUrl('');
    setResolvedDraft(null);
    setLinkTitle('');
    setLinkArtist('');
    setLinkCoverUrl('');
    setLinkError(null);
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const prepared: StagedLocalFile[] = await Promise.all(
      files.map(async (file) => {
        const objectUrl = URL.createObjectURL(file);
        const parsed = parseFilenameMetadata(file.name);
        const durationSec = await probeAudioDuration(objectUrl);
        return {
          id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          objectUrl,
          title: parsed.title,
          artist: parsed.artist,
          genre: 'Afropop',
          durationSec,
        };
      }),
    );

    setStagedFiles((prev) => [...prev, ...prepared]);
    e.target.value = '';
  };

  const addStagedFile = (item: StagedLocalFile, playNow: boolean) => {
    const track: MusicTrack = {
      id: item.id,
      title: item.title.trim() || 'Uploaded Track',
      artist: item.artist.trim() || 'Local Upload',
      genre: item.genre || 'Music',
      country: 'Local Device',
      durationSec: item.durationSec || 180,
      audioUrl: item.objectUrl,
      coverUrl: DEFAULT_CUSTOM_COVER,
      year: String(new Date().getFullYear()),
      license: 'Local Audio File',
      sourceLabel: 'Device Upload',
      isPreview: false,
      bitrateLabel: item.file.name.split('.').pop()?.toUpperCase() || 'AUDIO',
      storeLinks: [],
    };
    onAddTrack(track, {
      playlistId: targetPlaylistId || undefined,
      playNow,
    });
    setStagedFiles((prev) => prev.filter((f) => f.id !== item.id));
    flashStatus(`Added "${track.title}"`);
  };

  const addAllStagedFiles = () => {
    if (stagedFiles.length === 0) return;
    stagedFiles.forEach((item, idx) => {
      const track: MusicTrack = {
        id: item.id,
        title: item.title.trim() || 'Uploaded Track',
        artist: item.artist.trim() || 'Local Upload',
        genre: item.genre || 'Music',
        country: 'Local Device',
        durationSec: item.durationSec || 180,
        audioUrl: item.objectUrl,
        coverUrl: DEFAULT_CUSTOM_COVER,
        year: String(new Date().getFullYear()),
        license: 'Local Audio File',
        sourceLabel: 'Device Upload',
        isPreview: false,
        bitrateLabel: item.file.name.split('.').pop()?.toUpperCase() || 'AUDIO',
        storeLinks: [],
      };
      onAddTrack(track, {
        playlistId: targetPlaylistId || undefined,
        playNow: idx === 0,
      });
    });
    flashStatus(`Added ${stagedFiles.length} tracks to your library`);
    setStagedFiles([]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Add Music"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface)] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--sm-border)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--sm-accent-text)]">
              <Music2 size={14} />
              <span>Soundmark Music Importer</span>
            </div>
            <h2 className="font-display text-xl font-bold text-[var(--sm-text)]">
              Add Music to Your Library
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Music"
            className="p-1.5 rounded-lg text-[var(--sm-text-muted)] hover:text-[var(--sm-text)] hover:bg-[var(--sm-muted)]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Tabs & Playlist Destination */}
        <div className="px-6 py-3 border-b border-[var(--sm-border)] bg-[var(--sm-bg)]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--sm-muted)]">
            <button
              type="button"
              onClick={() => setActiveTab('search')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'search'
                  ? 'bg-[var(--sm-surface)] text-[var(--sm-text)] shadow-xs'
                  : 'text-[var(--sm-text-sec)] hover:text-[var(--sm-text)]'
              }`}
            >
              <Search size={13} />
              <span>Search &amp; Add</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('link')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'link'
                  ? 'bg-[var(--sm-surface)] text-[var(--sm-text)] shadow-xs'
                  : 'text-[var(--sm-text-sec)] hover:text-[var(--sm-text)]'
              }`}
            >
              <Link2 size={13} />
              <span>Paste Link</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'upload'
                  ? 'bg-[var(--sm-surface)] text-[var(--sm-text)] shadow-xs'
                  : 'text-[var(--sm-text-sec)] hover:text-[var(--sm-text)]'
              }`}
            >
              <Upload size={13} />
              <span>Upload File</span>
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--sm-text-sec)]">
            <ListPlus size={14} className="text-[var(--sm-accent-text)] shrink-0" />
            <select
              value={targetPlaylistId}
              onChange={(e) => setTargetPlaylistId(e.target.value)}
              aria-label="Target playlist"
              className="h-8 px-2.5 rounded-lg border border-[var(--sm-border)] bg-[var(--sm-surface)] text-xs text-[var(--sm-text)] focus:outline-none focus:border-[var(--sm-accent)]"
            >
              <option value="">Added Music Library only</option>
              {userPlaylists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  + Playlist: {pl.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Status Toast */}
        {statusMessage && (
          <div className="mx-6 mt-3 px-3.5 py-2 rounded-lg bg-[var(--sm-accent-soft)] border border-[var(--sm-accent)]/40 text-xs font-medium text-[var(--sm-accent-text)] flex items-center gap-2">
            <Check size={14} />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeTab === 'search' && (
            <div className="space-y-4">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--sm-text-muted)]"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search songs, Rwanda artists, Afrobeats, jazz..."
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-[var(--sm-bg)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)] placeholder:text-[var(--sm-text-muted)] focus:outline-none focus:border-[var(--sm-accent)]"
                  />
                </div>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-[var(--sm-accent)] text-[var(--sm-on-accent)] text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                >
                  Search
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_SEARCH_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setSearchQuery(chip);
                      void runSearch(chip);
                    }}
                    className="px-2.5 py-1 rounded-md border border-[var(--sm-border)] bg-[var(--sm-bg)] text-[11px] text-[var(--sm-text-sec)] hover:text-[var(--sm-text)] hover:border-[var(--sm-accent)]"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {searchLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--sm-text-muted)]">
                  <Loader2 size={15} className="animate-spin" />
                  <span>Searching playable music catalog...</span>
                </div>
              ) : searchResults.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--sm-text-sec)] border border-[var(--sm-border)] rounded-xl">
                  No tracks found for that search. Try another artist or song title.
                </div>
              ) : (
                <div className="divide-y divide-[var(--sm-border)] border border-[var(--sm-border)] rounded-xl overflow-hidden bg-[var(--sm-bg)]">
                  {searchResults.map((track) => {
                    const isAdded = addedTrackIds.has(track.id);
                    return (
                      <div
                        key={track.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[var(--sm-muted)]/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 shrink-0 rounded-md overflow-hidden border border-[var(--sm-border)]">
                            <CoverArtwork
                              src={track.coverUrl}
                              alt={track.title}
                              roundedClassName="rounded-none"
                              sizeIcon={16}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--sm-text)] truncate">
                              {track.title}
                            </div>
                            <div className="text-[11px] text-[var(--sm-text-sec)] truncate">
                              {track.artist} · {track.sourceLabel} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatDuration(track.durationSec, track.isLive)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onAddTrack(track, {
                                playlistId: targetPlaylistId || undefined,
                                playNow: true,
                              });
                              flashStatus(`Added & playing "${track.title}"`);
                            }}
                            title="Add and play now"
                            className="p-1.5 rounded-lg border border-[var(--sm-border)] text-[var(--sm-text-sec)] hover:text-[var(--sm-text)] hover:border-[var(--sm-accent)]"
                          >
                            <Play size={13} fill="currentColor" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onAddTrack(track, {
                                playlistId: targetPlaylistId || undefined,
                              });
                              flashStatus(`Added "${track.title}"`);
                            }}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              isAdded
                                ? 'bg-[var(--sm-accent-soft)] text-[var(--sm-accent-text)] border border-[var(--sm-accent)]/40'
                                : 'bg-[var(--sm-accent)] text-[var(--sm-on-accent)] hover:opacity-90'
                            }`}
                          >
                            {isAdded ? <Check size={12} /> : <Plus size={12} />}
                            <span>{isAdded ? 'Added' : 'Add'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'link' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--sm-text)] block">
                  YouTube, Spotify, or Direct Audio URL (.mp3, .ogg, .wav, .m3u8)
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or https://.../song.mp3"
                    className="flex-1 h-10 px-3 rounded-lg bg-[var(--sm-bg)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)] placeholder:text-[var(--sm-text-muted)] focus:outline-none focus:border-[var(--sm-accent)]"
                  />
                  <button
                    type="button"
                    onClick={handleResolveLink}
                    disabled={resolvingLink}
                    className="h-10 px-4 rounded-lg border border-[var(--sm-border)] bg-[var(--sm-muted)] text-xs font-semibold text-[var(--sm-text)] hover:border-[var(--sm-accent)] disabled:opacity-50 whitespace-nowrap"
                  >
                    {resolvingLink ? 'Fetching...' : 'Fetch Info'}
                  </button>
                </div>
              </div>

              {linkError && (
                <p className="text-xs text-red-500 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {linkError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--sm-text-sec)] block">
                    Track Title *
                  </label>
                  <input
                    type="text"
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder="e.g. Katerina"
                    className="w-full h-9 px-3 rounded-lg bg-[var(--sm-bg)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)] focus:outline-none focus:border-[var(--sm-accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--sm-text-sec)] block">
                    Artist Name
                  </label>
                  <input
                    type="text"
                    value={linkArtist}
                    onChange={(e) => setLinkArtist(e.target.value)}
                    placeholder="e.g. Bruce Melodie"
                    className="w-full h-9 px-3 rounded-lg bg-[var(--sm-bg)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)] focus:outline-none focus:border-[var(--sm-accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--sm-text-sec)] block">
                    Genre
                  </label>
                  <select
                    value={linkGenre}
                    onChange={(e) => setLinkGenre(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--sm-bg)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)] focus:outline-none focus:border-[var(--sm-accent)]"
                  >
                    {GENRE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--sm-text-sec)] block">
                    Country / Region
                  </label>
                  <input
                    type="text"
                    value={linkCountry}
                    onChange={(e) => setLinkCountry(e.target.value)}
                    placeholder="Rwanda or Global"
                    className="w-full h-9 px-3 rounded-lg bg-[var(--sm-bg)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)] focus:outline-none focus:border-[var(--sm-accent)]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--sm-text-sec)] block">
                  Cover Artwork URL (optional)
                </label>
                <input
                  type="url"
                  value={linkCoverUrl}
                  onChange={(e) => setLinkCoverUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-9 px-3 rounded-lg bg-[var(--sm-bg)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)] focus:outline-none focus:border-[var(--sm-accent)]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleAddLinkTrack(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--sm-border)] bg-[var(--sm-bg)] text-xs font-semibold text-[var(--sm-text)] hover:border-[var(--sm-accent)]"
                >
                  <Plus size={13} />
                  <span>Add to Library</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddLinkTrack(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--sm-accent)] text-[var(--sm-on-accent)] text-xs font-semibold hover:opacity-90"
                >
                  <Play size={13} fill="currentColor" />
                  <span>Add &amp; Play Now</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'upload' && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac"
                multiple
                onChange={handleFilesSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full p-8 rounded-xl border-2 border-dashed border-[var(--sm-border)] hover:border-[var(--sm-accent)] bg-[var(--sm-bg)] transition-colors flex flex-col items-center justify-center gap-2 text-center"
              >
                <Upload size={26} className="text-[var(--sm-accent-text)]" />
                <div className="text-sm font-semibold text-[var(--sm-text)]">
                  Select Audio Files from Your Device
                </div>
                <div className="text-xs text-[var(--sm-text-sec)] max-w-md">
                  Supports MP3, WAV, OGG, M4A, AAC, and FLAC. Files play instantly through Soundmark’s 5-band EQ and 3D stage.
                </div>
              </button>

              {stagedFiles.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--sm-text)]">
                      Ready to Add ({stagedFiles.length})
                    </span>
                    <button
                      type="button"
                      onClick={addAllStagedFiles}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--sm-accent)] text-[var(--sm-on-accent)] text-xs font-semibold hover:opacity-90"
                    >
                      <Plus size={13} />
                      <span>Add All &amp; Play</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {stagedFiles.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-bg)] space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              setStagedFiles((prev) =>
                                prev.map((f) =>
                                  f.id === item.id ? { ...f, title: e.target.value } : f,
                                ),
                              )
                            }
                            aria-label="Track title"
                            placeholder="Title"
                            className="h-8 px-2.5 rounded-lg bg-[var(--sm-surface)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)]"
                          />
                          <input
                            type="text"
                            value={item.artist}
                            onChange={(e) =>
                              setStagedFiles((prev) =>
                                prev.map((f) =>
                                  f.id === item.id ? { ...f, artist: e.target.value } : f,
                                ),
                              )
                            }
                            aria-label="Artist name"
                            placeholder="Artist"
                            className="h-8 px-2.5 rounded-lg bg-[var(--sm-surface)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)]"
                          />
                          <select
                            value={item.genre}
                            onChange={(e) =>
                              setStagedFiles((prev) =>
                                prev.map((f) =>
                                  f.id === item.id ? { ...f, genre: e.target.value } : f,
                                ),
                              )
                            }
                            aria-label="Genre"
                            className="h-8 px-2.5 rounded-lg bg-[var(--sm-surface)] border border-[var(--sm-border)] text-xs text-[var(--sm-text)]"
                          >
                            {GENRE_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--sm-text-muted)]">
                          <span className="truncate font-mono">
                            {item.file.name} · {formatDuration(item.durationSec)}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => addStagedFile(item, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--sm-accent)] text-[var(--sm-on-accent)] font-semibold"
                            >
                              <Play size={11} fill="currentColor" />
                              <span>Add &amp; Play</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => addStagedFile(item, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--sm-border)] text-[var(--sm-text)]"
                            >
                              <Plus size={11} />
                              <span>Add</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                URL.revokeObjectURL(item.objectUrl);
                                setStagedFiles((prev) => prev.filter((f) => f.id !== item.id));
                              }}
                              aria-label="Remove staged file"
                              className="p-1 text-[var(--sm-text-muted)] hover:text-red-500"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
