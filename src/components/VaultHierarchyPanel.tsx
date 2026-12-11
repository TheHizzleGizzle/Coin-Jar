import React, { useMemo, useState } from 'react';
import {
  Camera,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { COIN_SERIES_LIST } from '../data/numismaticCatalog';
import type {
  ArchiveBatch,
  CoinRecord,
  CoinSeriesId,
  VaultCollection,
  VaultProfile,
} from '../types/coin';
import { formatCurrency, formatPriceRange, summarizeEstate } from '../utils/numismatics';

interface VaultHierarchyPanelProps {
  profiles: VaultProfile[];
  collections: VaultCollection[];
  batches: ArchiveBatch[];
  coins: CoinRecord[];
  silverSpotUsd: number;
  selectedProfileId: string | null;
  onSelectProfile: (profileId: string | null) => void;
  onCreateProfile: (name: string, relationshipNote: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onCreateCollection: (profileId: string, name: string, description: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onCreateBatch: (
    profileId: string,
    collectionId: string,
    name: string,
    locationNote: string,
    defaultSeries: CoinSeriesId
  ) => void;
  onDeleteBatch: (batchId: string) => void;
  onStartScanning: (batchId?: string) => void;
  onOpenLedgerForScope: (scope: {
    profileId?: string;
    collectionId?: string;
    batchId?: string;
  }) => void;
  onQuickStartVault: () => void;
  onLoadSampleDemo: () => void;
}

type ConfirmDeleteTarget =
  | { kind: 'profile'; id: string }
  | { kind: 'collection'; id: string }
  | { kind: 'batch'; id: string }
  | null;

export function VaultHierarchyPanel({
  profiles,
  collections,
  batches,
  coins,
  silverSpotUsd,
  selectedProfileId,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  onCreateCollection,
  onDeleteCollection,
  onCreateBatch,
  onDeleteBatch,
  onStartScanning,
  onOpenLedgerForScope,
  onQuickStartVault,
  onLoadSampleDemo,
}: VaultHierarchyPanelProps) {
  const [showNewProfile, setShowNewProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileNote, setProfileNote] = useState('');

  const [addingCollForProfileId, setAddingCollForProfileId] = useState<string | null>(null);
  const [collName, setCollName] = useState('');
  const [collDesc, setCollDesc] = useState('');

  const [addingBoxForCollId, setAddingBoxForCollId] = useState<string | null>(null);
  const [boxName, setBoxName] = useState('');
  const [boxNote, setBoxNote] = useState('');
  const [boxSeries, setBoxSeries] = useState<CoinSeriesId>('morgan_dollar');

  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteTarget>(null);

  const visibleProfiles = useMemo(() => {
    if (!selectedProfileId) return profiles;
    const match = profiles.filter((p) => p.id === selectedProfileId);
    return match.length > 0 ? match : profiles;
  }, [profiles, selectedProfileId]);

  const statsByBatchId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof summarizeEstate>>();
    for (const b of batches) {
      map.set(
        b.id,
        summarizeEstate(
          coins.filter((c) => c.batchId === b.id),
          silverSpotUsd
        )
      );
    }
    return map;
  }, [batches, coins, silverSpotUsd]);

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = profileName.trim();
    if (!trimmed) return;
    onCreateProfile(trimmed, profileNote.trim());
    setProfileName('');
    setProfileNote('');
    setShowNewProfile(false);
  };

  const handleCollectionSubmit = (e: React.FormEvent, profileId: string) => {
    e.preventDefault();
    const trimmed = collName.trim();
    if (!trimmed) return;
    onCreateCollection(profileId, trimmed, collDesc.trim());
    setCollName('');
    setCollDesc('');
    setAddingCollForProfileId(null);
  };

  const handleBoxSubmit = (e: React.FormEvent, profileId: string, collectionId: string) => {
    e.preventDefault();
    const trimmed = boxName.trim();
    if (!trimmed) return;
    onCreateBatch(profileId, collectionId, trimmed, boxNote.trim(), boxSeries);
    setBoxName('');
    setBoxNote('');
    setBoxSeries('morgan_dollar');
    setAddingBoxForCollId(null);
  };

  return (
    <section
      aria-label="Vault hierarchy: Profiles, Collections, and Boxes"
      className="pixel-panel p-5 sm:p-6 space-y-4"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#7DD3FC]" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-bold text-[#F1F5F9]">
              Vault Hierarchy
            </h2>
          </div>
          <p className="text-xs text-[#94A3B8]">
            Organized cleanly as{' '}
            <span className="text-[#E2E8F0] font-semibold">Profile › Collection › Boxes</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewProfile((prev) => !prev)}
          className="pixel-btn-ghost min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#FBBF24] whitespace-nowrap cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
          New Profile
        </button>
      </div>

      {/* Inline Create Profile Form */}
      {showNewProfile && (
        <form
          onSubmit={handleProfileSubmit}
          className="pixel-inset p-4 space-y-3 border border-[var(--accent-primary)]/50"
        >
          <div className="text-xs font-display font-bold text-[#FBBF24]">
            Create New Vault Profile
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-profile-name" className="block text-xs text-[#94A3B8] mb-1">
                Profile Name
              </label>
              <input
                id="new-profile-name"
                type="text"
                required
                maxLength={80}
                placeholder="e.g., Papa & Mimi"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 text-sm text-[#F1F5F9] placeholder-[#64748B] bg-[var(--bg-surface)] border border-[var(--border-main)] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="new-profile-note" className="block text-xs text-[#94A3B8] mb-1">
                Family / Estate Note (Optional)
              </label>
              <input
                id="new-profile-note"
                type="text"
                maxLength={200}
                placeholder="e.g., Grandparents’ safe & dresser tins"
                value={profileNote}
                onChange={(e) => setProfileNote(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 text-sm text-[#F1F5F9] placeholder-[#64748B] bg-[var(--bg-surface)] border border-[var(--border-main)] rounded-lg"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="pixel-btn-amber min-h-[36px] px-4 py-1.5 font-display text-xs font-bold cursor-pointer"
            >
              Create Profile
            </button>
            <button
              type="button"
              onClick={() => setShowNewProfile(false)}
              className="pixel-btn-ghost min-h-[36px] px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Clean Empty Vault Onboarding State */}
      {profiles.length === 0 ? (
        <div className="pixel-inset p-6 text-center space-y-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5 text-[#FBBF24]" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-[#F1F5F9]">
              Your Vault Is Clean &amp; Ready
            </h3>
            <p className="text-xs text-[#A8B5C8] max-w-md mx-auto leading-relaxed">
              Start by setting up a family Profile (like <strong>Papa &amp; Mimi</strong>), then add
              Collections and individual Boxes or Rolls as you sort.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onQuickStartVault}
              className="pixel-btn-amber min-h-[40px] inline-flex items-center gap-2 px-4 py-2 font-display text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Quick Start: Papa &amp; Mimi Vault
            </button>
            <button
              type="button"
              onClick={() => setShowNewProfile(true)}
              className="pixel-btn-ghost min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#7DD3FC] cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Custom Profile
            </button>
            <button
              type="button"
              onClick={onLoadSampleDemo}
              className="text-xs font-semibold text-[#94A3B8] hover:text-[#F1F5F9] inline-flex items-center gap-1 px-2.5 py-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Load Sample Demo
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Profile Scope Switcher Tabs */}
          <div
            role="tablist"
            aria-label="Filter vault by profile"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedProfileId === null}
              onClick={() => onSelectProfile(null)}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                selectedProfileId === null
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-border)] font-bold'
                  : 'bg-[var(--bg-inset)] text-[#CBD5E1] border-[var(--border-inset)] hover:border-[var(--border-ghost)]'
              }`}
            >
              All Profiles ({profiles.length})
            </button>
            {profiles.map((p) => {
              const active = selectedProfileId === p.id;
              const pBatchIds = new Set(
                batches.filter((b) => b.profileId === p.id).map((b) => b.id)
              );
              const pCoinCount = coins
                .filter((c) => pBatchIds.has(c.batchId))
                .reduce((sum, c) => sum + Math.max(1, c.quantity || 1), 0);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectProfile(p.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-border)] font-bold'
                      : 'bg-[var(--bg-inset)] text-[#CBD5E1] border-[var(--border-inset)] hover:border-[var(--border-ghost)]'
                  }`}
                >
                  {p.name} · <span className="font-mono tabular-nums">{pCoinCount}</span>
                </button>
              );
            })}
          </div>

          {/* Nested Tree: Profile -> Collections -> Boxes */}
          <div className="space-y-4">
            {visibleProfiles.map((profile) => {
              const profileColls = collections.filter((c) => c.profileId === profile.id);
              const profileBatches = batches.filter((b) => b.profileId === profile.id);
              const profileBatchIds = new Set(profileBatches.map((b) => b.id));
              const profileStats = summarizeEstate(
                coins.filter((c) => profileBatchIds.has(c.batchId)),
                silverSpotUsd
              );

              return (
                <div
                  key={profile.id}
                  className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-inset)]/75 overflow-hidden"
                >
                  {/* Profile Header Row */}
                  <div className="px-4 py-3 bg-[var(--bg-inset)] border-b border-[var(--border-inset)] flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-[#7DD3FC]">
                          Profile
                        </span>
                        <span className="text-sm font-display font-bold text-[#F1F5F9] truncate">
                          {profile.name}
                        </span>
                      </div>
                      <div className="text-xs text-[#94A3B8] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {profile.relationshipNote && <span>{profile.relationshipNote}</span>}
                        <span className="font-mono tabular-nums text-[#CBD5E1]">
                          {profileStats.totalPieces} coins ·{' '}
                          {formatPriceRange(
                            profileStats.totalLowEstimate,
                            profileStats.totalHighEstimate
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setAddingCollForProfileId((prev) =>
                            prev === profile.id ? null : profile.id
                          )
                        }
                        className="pixel-btn-ghost min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#7DD3FC] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Collection
                      </button>

                      {confirmDelete?.kind === 'profile' && confirmDelete.id === profile.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProfile(profile.id);
                              setConfirmDelete(null);
                            }}
                            className="min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-bold bg-[#EF4444] text-white cursor-pointer"
                          >
                            Delete All
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(null)}
                            className="min-h-[32px] px-2 text-xs text-[#94A3B8] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete profile ${profile.name}`}
                          onClick={() => setConfirmDelete({ kind: 'profile', id: profile.id })}
                          className="min-h-[32px] min-w-[32px] rounded-lg inline-flex items-center justify-center text-[#94A3B8] hover:text-[#FCA5A5] hover:bg-[#2B1216] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline New Collection Form */}
                  {addingCollForProfileId === profile.id && (
                    <form
                      onSubmit={(e) => handleCollectionSubmit(e, profile.id)}
                      className="p-3.5 border-b border-[var(--border-inset)] bg-[var(--bg-surface)]/80 space-y-2.5"
                    >
                      <div className="text-xs font-semibold text-[#7DD3FC]">
                        Add Collection to {profile.name}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          required
                          maxLength={80}
                          aria-label="New collection name"
                          placeholder="Collection name (e.g., Bedroom Safe)"
                          value={collName}
                          onChange={(e) => setCollName(e.target.value)}
                          className="min-h-[36px] px-3 py-1.5 text-xs sm:text-sm text-[#F1F5F9] placeholder-[#64748B] bg-[var(--bg-inset)] border border-[var(--border-main)] rounded-lg"
                        />
                        <input
                          type="text"
                          maxLength={200}
                          aria-label="Collection description"
                          placeholder="Description (e.g., Silver tubes & albums)"
                          value={collDesc}
                          onChange={(e) => setCollDesc(e.target.value)}
                          className="min-h-[36px] px-3 py-1.5 text-xs sm:text-sm text-[#F1F5F9] placeholder-[#64748B] bg-[var(--bg-inset)] border border-[var(--border-main)] rounded-lg"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="pixel-btn-amber min-h-[34px] px-3.5 py-1 text-xs font-bold cursor-pointer"
                        >
                          Add Collection
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingCollForProfileId(null)}
                          className="pixel-btn-ghost min-h-[34px] px-3 py-1 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Collections List */}
                  <div className="p-3.5 space-y-3">
                    {profileColls.length === 0 ? (
                      <div className="text-xs text-[#94A3B8] py-2 flex items-center justify-between gap-2">
                        <span>No collections yet under {profile.name}.</span>
                        <button
                          type="button"
                          onClick={() => setAddingCollForProfileId(profile.id)}
                          className="text-[#FBBF24] font-semibold hover:underline cursor-pointer"
                        >
                          + Add First Collection
                        </button>
                      </div>
                    ) : (
                      profileColls.map((coll) => {
                        const collBatches = batches.filter((b) => b.collectionId === coll.id);
                        const collBatchIds = new Set(collBatches.map((b) => b.id));
                        const collStats = summarizeEstate(
                          coins.filter((c) => collBatchIds.has(c.batchId)),
                          silverSpotUsd
                        );

                        return (
                          <div
                            key={coll.id}
                            className="rounded-xl border border-[var(--border-inset)] bg-[var(--bg-surface)]/90 p-3.5 space-y-2.5"
                          >
                            {/* Collection Header */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 flex items-start gap-2">
                                <Layers
                                  className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-sm font-semibold text-[#F1F5F9]">
                                      {coll.name}
                                    </span>
                                    <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                                      ({collBatches.length}{' '}
                                      {collBatches.length === 1 ? 'box' : 'boxes'} ·{' '}
                                      {collStats.totalPieces} coins)
                                    </span>
                                  </div>
                                  {coll.description && (
                                    <div className="text-xs text-[#94A3B8] truncate">
                                      {coll.description}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenLedgerForScope({
                                      profileId: profile.id,
                                      collectionId: coll.id,
                                    })
                                  }
                                  className="min-h-[30px] px-2 py-1 text-[11px] font-semibold text-[#7DD3FC] hover:underline cursor-pointer"
                                >
                                  Ledger
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAddingBoxForCollId((prev) =>
                                      prev === coll.id ? null : coll.id
                                    )
                                  }
                                  className="pixel-btn-ghost min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#FBBF24] cursor-pointer"
                                >
                                  <FolderPlus className="w-3 h-3" aria-hidden="true" />
                                  Add Box
                                </button>

                                {confirmDelete?.kind === 'collection' &&
                                confirmDelete.id === coll.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeleteCollection(coll.id);
                                        setConfirmDelete(null);
                                      }}
                                      className="min-h-[30px] rounded-lg px-2 py-0.5 text-[11px] font-bold bg-[#EF4444] text-white cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDelete(null)}
                                      className="text-[11px] text-[#94A3B8] px-1 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Delete collection ${coll.name}`}
                                    onClick={() =>
                                      setConfirmDelete({ kind: 'collection', id: coll.id })
                                    }
                                    className="min-h-[30px] min-w-[30px] rounded-lg inline-flex items-center justify-center text-[#94A3B8] hover:text-[#FCA5A5] hover:bg-[#2B1216] transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Inline New Box Form */}
                            {addingBoxForCollId === coll.id && (
                              <form
                                onSubmit={(e) => handleBoxSubmit(e, profile.id, coll.id)}
                                className="ml-3 pl-3 border-l-2 border-[#F59E0B]/50 py-2 space-y-2"
                              >
                                <div className="text-[11px] font-semibold text-[#FBBF24]">
                                  New Box / Roll inside {coll.name}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <input
                                    type="text"
                                    required
                                    maxLength={80}
                                    aria-label="New box or roll name"
                                    placeholder="Box name (e.g., Green Tin #1)"
                                    value={boxName}
                                    onChange={(e) => setBoxName(e.target.value)}
                                    className="min-h-[34px] px-2.5 py-1 text-xs text-[#F1F5F9] placeholder-[#64748B] bg-[var(--bg-inset)] border border-[var(--border-main)] rounded-lg"
                                  />
                                  <input
                                    type="text"
                                    maxLength={200}
                                    aria-label="Box location note"
                                    placeholder="Storage note (optional)"
                                    value={boxNote}
                                    onChange={(e) => setBoxNote(e.target.value)}
                                    className="min-h-[34px] px-2.5 py-1 text-xs text-[#F1F5F9] placeholder-[#64748B] bg-[var(--bg-inset)] border border-[var(--border-main)] rounded-lg"
                                  />
                                  <select
                                    aria-label="Default coin series for box"
                                    value={boxSeries}
                                    onChange={(e) => setBoxSeries(e.target.value as CoinSeriesId)}
                                    className="min-h-[34px] px-2 py-1 text-xs text-[#F1F5F9] bg-[var(--bg-inset)] border border-[var(--border-main)] rounded-lg"
                                  >
                                    {COIN_SERIES_LIST.map((s) => (
                                      <option key={s.id} value={s.id}>
                                        {s.shortName}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="submit"
                                    className="pixel-btn-amber min-h-[32px] px-3 py-1 text-xs font-bold cursor-pointer"
                                  >
                                    Create Box
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAddingBoxForCollId(null)}
                                    className="pixel-btn-ghost min-h-[32px] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            )}

                            {/* Nested Boxes inside this Collection */}
                            {collBatches.length === 0 ? (
                              <div className="ml-3 pl-3 border-l-2 border-[var(--border-inset)] py-1 text-xs text-[#94A3B8]">
                                No boxes yet — tap <strong>Add Box</strong> to start organizing
                                coins here.
                              </div>
                            ) : (
                              <div className="ml-3 pl-3 border-l-2 border-[var(--border-main)] divide-y divide-[var(--border-inset)]">
                                {collBatches.map((batch) => {
                                  const bStats = statsByBatchId.get(batch.id);
                                  return (
                                    <div
                                      key={batch.id}
                                      className="py-2.5 first:pt-1 last:pb-0.5 flex flex-wrap items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0 flex-1 flex items-start gap-2">
                                        <FolderOpen
                                          className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0 mt-0.5"
                                          aria-hidden="true"
                                        />
                                        <div className="min-w-0">
                                          <div className="text-xs sm:text-sm font-semibold text-[#F1F5F9] truncate">
                                            {batch.name}
                                          </div>
                                          <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums truncate">
                                            {bStats?.totalPieces ?? 0} coins · Melt{' '}
                                            {formatCurrency(bStats?.totalMeltFloor ?? 0)} ·{' '}
                                            <span className="text-[#E2E8F0]">
                                              {formatPriceRange(
                                                bStats?.totalLowEstimate ?? 0,
                                                bStats?.totalHighEstimate ?? 0
                                              )}
                                            </span>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => onStartScanning(batch.id)}
                                          className="pixel-btn-ghost min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#FBBF24] whitespace-nowrap cursor-pointer"
                                        >
                                          <Camera className="w-3 h-3" aria-hidden="true" />
                                          Scan Box
                                        </button>
                                        <button
                                          type="button"
                                          aria-label={`View ${batch.name} in ledger`}
                                          onClick={() =>
                                            onOpenLedgerForScope({
                                              profileId: profile.id,
                                              collectionId: coll.id,
                                              batchId: batch.id,
                                            })
                                          }
                                          className="min-h-[32px] min-w-[30px] rounded-lg inline-flex items-center justify-center text-[#7DD3FC] hover:bg-white/8 cursor-pointer"
                                        >
                                          <ChevronRight className="w-4 h-4" aria-hidden="true" />
                                        </button>

                                        {confirmDelete?.kind === 'batch' &&
                                        confirmDelete.id === batch.id ? (
                                          <div className="inline-flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                onDeleteBatch(batch.id);
                                                setConfirmDelete(null);
                                              }}
                                              className="min-h-[30px] rounded-lg px-2 py-0.5 text-[11px] font-bold bg-[#EF4444] text-white cursor-pointer"
                                            >
                                              Delete
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDelete(null)}
                                              className="text-[11px] text-[#94A3B8] px-1 cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            aria-label={`Delete box ${batch.name}`}
                                            onClick={() =>
                                              setConfirmDelete({ kind: 'batch', id: batch.id })
                                            }
                                            className="min-h-[30px] min-w-[30px] rounded-lg inline-flex items-center justify-center text-[#94A3B8] hover:text-[#FCA5A5] hover:bg-[#2B1216] transition-colors cursor-pointer"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
