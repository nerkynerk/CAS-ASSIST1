import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextInput } from 'react-native';

import { ChoiceCards, CheckChips } from '@/components/ui/choice';
import DateTimeField from '@/components/ui/date-time-field';
import {
  ActionButton,
  ARRIVES,
  FieldError,
  FilterChips,
  KeyValueRow,
  Notice,
  StatusBadge,
  SurfaceCard,
  TextField,
  formatRelative,
  heading,
  type StatusTone,
} from '@/components/ui/academic-ui';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { fromLocalInputValue, toLocalInputValue } from '@/lib/dates';
import { describeError } from '@/lib/errors';
import { randomUuid } from '@/lib/ids';
import {
  addAppointmentSlot,
  bookOfficeVisit,
  cancelOfficeVisitBooking,
  checkInOfficeVisit,
  checkInWindow,
  formatVisitDay,
  formatVisitSlot,
  formatVisitTimeRange,
  listAppointmentSlots,
  requestOfficeVisit,
  rescheduleOfficeVisit,
  withdrawOfficeVisit,
  type OfficeVisitState,
  type VisitSlot,
} from '@/lib/office-visits';
import { supabase } from '@/lib/supabase';
import { showToast } from '@/lib/toast';
import { VISIT_LABEL } from '@/lib/visits';

type Viewer = 'student' | 'staff';

export interface OfficeVisitCardProps {
  ticketId: string;
  reference: string;
  viewer: Viewer;
  /** The viewer may act now: an active student owner, or active CAS staff. */
  canAct: boolean;
  resolved: boolean;
  visit: {
    state: OfficeVisitState | null;
    loading: boolean;
    error: string | null;
    reload: () => Promise<void>;
    apply: (next: OfficeVisitState) => void;
  };
  /** The request changed stage or needs reloading (status, thread). */
  onChanged: () => Promise<void>;
  /** "None of these times work": put the cursor in the reply box. */
  onReplyInstead?: () => void;
}

const bookable = (slot: VisitSlot) => !slot.full && !slot.past && !slot.cancelled;

function slotNote(slot: VisitSlot): string {
  if (slot.cancelled) return 'removed by CAS staff';
  if (slot.past) return 'already started';
  if (slot.full) return 'full';
  return slot.remaining === 1 ? '1 place left' : `${slot.remaining} places left`;
}

/**
 * The office visit on one request, for the student and for staff. Both read the same server state, so
 * the confirmed date, time, desk, location and instructions are identical on both sides and stay on
 * the request after any toast has gone.
 */
export function OfficeVisitCard({ ticketId, reference, viewer, canAct, resolved, visit, onChanged, onReplyInstead }: OfficeVisitCardProps) {
  const { colors } = useAppTheme();
  const { state, loading, error, reload, apply } = visit;
  const [composing, setComposing] = useState(false);
  const request = state?.request ?? null;
  const booking = state?.appointment ?? null;
  const active = booking && (booking.status === 'booked' || booking.status === 'checked_in') ? booking : null;

  if (loading && !state) {
    return viewer === 'staff' ? <SurfaceCard style={styles.card}><SkeletonBlock label="Loading the office visit" lines={1} /></SurfaceCard> : null;
  }
  if (error && !state) {
    return (
      <SurfaceCard style={styles.card}>
        <Notice tone="error" message={error} action={{ label: 'Try again', onPress: () => { void reload(); } }} />
      </SurfaceCard>
    );
  }

  const done = async (next: OfficeVisitState, message: string) => {
    apply(next);
    showToast(message, { id: `office-visit-${ticketId}` });
    await onChanged();
  };

  if (!request || (viewer === 'staff' && composing)) {
    if (viewer === 'student' || resolved || !canAct) return null;
    return (
      <SurfaceCard style={styles.card}>
        <Header title="Office visit" />
        {composing ? (
          <OfficeVisitForm
            ticketId={ticketId}
            initial={request?.status === 'open' ? { reason: request.reason, bring: request.bring ?? '', location: request.location, slotIds: state?.slots.filter(bookable).map(slot => slot.id) ?? [] } : null}
            onCancel={() => setComposing(false)}
            onSent={async next => { setComposing(false); await done(next, `Office visit requested. ${reference} is now Action Required and the student was notified.`); }}
          />
        ) : (
          <>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Ask the student to come to the CAS office when the concern needs to be handled in person. You offer the times; the student books one on this request.
            </Text>
            <ActionButton label="Request an office visit" variant="secondary" icon={{ ios: 'calendar.badge.plus', android: 'event_available', web: 'event_available' }} onPress={() => setComposing(true)} style={styles.start} />
          </>
        )}
      </SurfaceCard>
    );
  }

  const badge: { label: string; tone: StatusTone } = request.status === 'withdrawn'
    ? { label: 'Cancelled', tone: 'muted' }
    : request.status === 'completed'
      ? { label: 'Checked in', tone: 'success' }
      : active ? { label: 'Booked', tone: 'success' } : { label: 'Choose a time', tone: 'warning' };
  const title = request.status === 'open' && !active
    ? viewer === 'student' ? 'Visit the CAS office' : 'Office visit requested'
    : active?.status === 'booked' ? 'Office visit booked' : 'Office visit';

  return (
    <SurfaceCard style={styles.card}>
      <Header title={title} badge={badge} />
      {request.status === 'withdrawn' ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {request.close_reason === 'The request was resolved'
            ? 'The office visit was closed when the request was resolved.'
            : `CAS staff cancelled the office visit${request.close_reason ? `: ${request.close_reason}` : '.'}`}
        </Text>
      ) : null}

      {active ? <Confirmation state={state!} /> : <VisitDetails request={request} />}

      {request.status === 'completed' && active ? <CheckedIn state={state!} viewer={viewer} /> : null}

      {request.status === 'open' && !active ? (
        <ChooseTime
          state={state!}
          viewer={viewer}
          canAct={canAct}
          reference={reference}
          onBooked={next => done(next, viewer === 'student' ? 'Visit booked. The details are saved on this request.' : 'Booking saved.')}
          onReplyInstead={onReplyInstead}
          onRefresh={reload}
          onEdit={() => setComposing(true)}
          onWithdrawn={next => done(next, `Office visit cancelled. ${reference} is back with CAS staff.`)}
        />
      ) : null}

      {request.status === 'open' && active?.status === 'booked' ? (
        <BookedActions
          state={state!}
          viewer={viewer}
          canAct={canAct}
          onChanged={(next, message) => done(next, message)}
          onRefresh={reload}
        />
      ) : null}

      {viewer === 'staff' && canAct && !resolved && request.status === 'withdrawn' ? (
        <ActionButton label="Request an office visit again" variant="secondary" size="sm" onPress={() => setComposing(true)} style={styles.start} />
      ) : null}
    </SurfaceCard>
  );
}

function Header({ title, badge }: { title: string; badge?: { label: string; tone: StatusTone } }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.head}>
      <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>{title}</Text>
      {badge ? <StatusBadge label={badge.label} tone={badge.tone} /> : null}
    </View>
  );
}

/** Why, what to bring and where to go, in the words staff wrote. */
function VisitDetails({ request }: { request: NonNullable<OfficeVisitState['request']> }) {
  return (
    <View>
      <KeyValueRow label="Why" value={request.reason} />
      {request.bring ? <KeyValueRow label="Bring" value={request.bring} /> : null}
      <KeyValueRow label="Where" value={request.location} />
    </View>
  );
}

/** The booked visit, identical for the student and for staff. */
function Confirmation({ state }: { state: OfficeVisitState }) {
  const { colors } = useAppTheme();
  const booking = state.appointment!;
  const request = state.request!;
  return (
    <View style={[styles.confirmation, { borderColor: colors.success, backgroundColor: colors.successBg }]} accessible accessibilityLabel={`Office visit booked for ${formatVisitSlot(booking.slot)} at the ${booking.slot.desk_name}, ${request.location}.`}>
      <Text style={[styles.when, { color: colors.navy }]}>{formatVisitDay(booking.slot.starts_at)}</Text>
      <Text style={[styles.whenTime, { color: colors.navy }]}>{formatVisitTimeRange(booking.slot)}</Text>
      <View style={styles.confirmationRows}>
        <KeyValueRow label="Desk" value={booking.slot.desk_name} />
        <KeyValueRow label="Where" value={request.location} />
        {request.bring ? <KeyValueRow label="Bring" value={request.bring} /> : null}
        <KeyValueRow label="Why" value={request.reason} />
      </View>
    </View>
  );
}

function CheckedIn({ state, viewer }: { state: OfficeVisitState; viewer: Viewer }) {
  const { colors } = useAppTheme();
  const booking = state.appointment!;
  const desk = booking.visit;
  let line = `Checked in ${booking.checked_in_at ? formatRelative(booking.checked_in_at) : ''}.`;
  if (desk) {
    line += desk.status === 'waiting'
      ? ` In line at the ${desk.desk_name}, number ${desk.position ?? '?'}. ${viewer === 'student' ? 'You will be called when it is your turn.' : 'Call the student from the desk panel in the queue.'}`
      : ` ${VISIT_LABEL[desk.status]} at the ${desk.desk_name}.`;
  }
  return <Text style={[styles.meta, { color: colors.textSecondary }]}>{line}</Text>;
}

function ChooseTime({ state, viewer, canAct, reference, onBooked, onReplyInstead, onRefresh, onEdit, onWithdrawn }: {
  state: OfficeVisitState;
  viewer: Viewer;
  canAct: boolean;
  reference: string;
  onBooked: (next: OfficeVisitState) => Promise<void>;
  onReplyInstead?: () => void;
  onRefresh: () => Promise<void>;
  onEdit: () => void;
  onWithdrawn: (next: OfficeVisitState) => Promise<void>;
}) {
  const { colors } = useAppTheme();
  const [choice, setChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false);
  const pressKey = useRef<string | null>(null);
  const request = state.request!;
  const open = state.slots.filter(bookable);
  const unavailable = state.slots.filter(slot => !bookable(slot));
  const lastBooking = state.appointment;

  async function book() {
    if (!choice || saving) return;
    // One key per press; a retry after a lost answer sends the same key and gets the same booking back.
    pressKey.current ??= randomUuid();
    setSaving(true); setError(null);
    try {
      const next = await bookOfficeVisit(request.id, choice, pressKey.current);
      pressKey.current = null;
      await onBooked(next);
    } catch (cause) {
      pressKey.current = null;
      setError(describeError(cause, 'The booking was not saved. Try again.'));
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function withdraw() {
    setSaving(true); setError(null);
    try {
      await onWithdrawn(await withdrawOfficeVisit(request.id));
    } catch (cause) {
      setError(describeError(cause, 'The office visit was not cancelled. Try again.'));
    } finally {
      setSaving(false); setConfirmingWithdraw(false);
    }
  }

  if (viewer === 'staff') {
    return (
      <View style={styles.section}>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>Waiting for the student to choose one of these times.</Text>
        <View role="list" style={styles.slotList}>
          {state.slots.map(slot => (
            <Text key={slot.id} role="listitem" style={[styles.slotLine, { color: slot.full || slot.past || slot.cancelled ? colors.textSecondary : colors.text }]}>
              {formatVisitSlot(slot)}, {slot.desk_name} ({slotNote(slot)})
            </Text>
          ))}
        </View>
        {lastBooking?.status === 'cancelled' ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]}>The last booking was cancelled{lastBooking.close_reason ? `: ${lastBooking.close_reason}` : ''}.</Text>
        ) : null}
        {error ? <Notice tone="error" message={error} /> : null}
        {canAct ? (
          confirmingWithdraw ? (
            <View style={[styles.confirm, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
              <Text style={[styles.confirmText, { color: colors.navy }]}>Cancel the office visit for {reference}? The student is told it is no longer needed and the request comes back to staff.</Text>
              <View style={styles.actions}>
                <ActionButton label="Keep the visit" variant="secondary" size="sm" onPress={() => setConfirmingWithdraw(false)} disabled={saving} />
                <ActionButton label="Cancel office visit" size="sm" onPress={() => { void withdraw(); }} loading={saving} />
              </View>
            </View>
          ) : (
            <View style={styles.actions}>
              <ActionButton label="Change offered times" variant="secondary" size="sm" onPress={onEdit} />
              <ActionButton label="Cancel office visit" variant="ghost" size="sm" onPress={() => setConfirmingWithdraw(true)} />
            </View>
          )
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.section}>
      {lastBooking?.status === 'cancelled' ? (
        <Notice tone="warning" message={`Your booking for ${formatVisitSlot(lastBooking.slot)} was cancelled${lastBooking.close_reason ? ` (${lastBooking.close_reason.toLowerCase()})` : ''}. Choose another time.`} />
      ) : null}
      {open.length ? (
        <>
          <Text style={[styles.label, { color: colors.navy }]}>Choose a time</Text>
          <ChoiceCards
            label="Choose a time"
            value={choice}
            onChange={setChoice}
            disabled={!canAct || saving}
            options={open.map(slot => ({ value: slot.id, label: formatVisitSlot(slot), description: `${slot.desk_name}, ${slotNote(slot)}` }))}
          />
        </>
      ) : (
        <Notice tone="info" message="None of the offered times are still available. Reply below to ask CAS staff for another time." />
      )}
      {unavailable.length ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Not available: {unavailable.map(slot => `${formatVisitSlot(slot)} (${slotNote(slot)})`).join('; ')}.
        </Text>
      ) : null}
      {error ? <Notice tone="error" message={error} /> : null}
      {canAct ? (
        <View style={styles.actions}>
          {open.length ? <ActionButton label="Book this time" onPress={() => { void book(); }} loading={saving} disabled={!choice || saving} /> : null}
          <ActionButton label="None of these times work" variant="ghost" onPress={onReplyInstead} disabled={saving || !onReplyInstead} />
        </View>
      ) : null}
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        If none of these times work, reply in the conversation below and CAS staff will offer others.
      </Text>
    </View>
  );
}

function BookedActions({ state, viewer, canAct, onChanged, onRefresh }: {
  state: OfficeVisitState;
  viewer: Viewer;
  canAct: boolean;
  onChanged: (next: OfficeVisitState, message: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const { colors } = useAppTheme();
  const booking = state.appointment!;
  const [mode, setMode] = useState<'idle' | 'change' | 'cancel'>('idle');
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState<'check_in' | 'change' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pressKey = useRef<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const checkIn = checkInWindow(booking.slot, now);
  const today = new Date(booking.slot.starts_at).toDateString() === new Date(now).toDateString();
  const alternatives = state.slots.filter(slot => slot.id !== booking.slot.id && bookable(slot));
  const canCheckIn = viewer === 'student' ? checkIn.open : today;

  async function run(action: 'check_in' | 'change' | 'cancel') {
    if (busy) return;
    setBusy(action); setError(null);
    try {
      if (action === 'check_in') {
        const next = await checkInOfficeVisit(booking.id);
        await onChanged(next, viewer === 'student' ? 'Checked in. You are in line at the desk.' : 'Student checked in and added to the desk line.');
      } else if (action === 'change') {
        if (!choice) return;
        pressKey.current ??= randomUuid();
        const next = await rescheduleOfficeVisit(booking.id, choice, pressKey.current);
        pressKey.current = null;
        setMode('idle'); setChoice('');
        await onChanged(next, 'Visit moved to the new time.');
      } else {
        const next = await cancelOfficeVisitBooking(booking.id);
        setMode('idle');
        await onChanged(next, viewer === 'student' ? 'Booking cancelled. You can choose another time or reply to CAS staff.' : 'Booking cancelled. The student was notified.');
      }
    } catch (cause) {
      pressKey.current = null;
      setError(describeError(cause, action === 'change' ? 'Your booking was not changed. It is still for the original time.' : 'That change was not saved. Try again.'));
      await onRefresh();
    } finally {
      setBusy(null);
    }
  }

  if (!canAct) return null;
  return (
    <View style={styles.section}>
      {viewer === 'student' ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {checkIn.open
            ? 'When you are at the CAS office, check in here so the desk staff know you have arrived.'
            : checkIn.ended
              ? 'Your time has passed. Ask the CAS desk staff for help, or change the time below.'
              : `Check in opens at ${checkIn.opensAt.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', hour12: true })} on ${formatVisitDay(booking.slot.starts_at)}. You can also tell the desk staff you have arrived.`}
        </Text>
      ) : (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {today ? 'When the student arrives, check them in to add them to the desk line.' : 'Check-in is available on the day of the visit.'}
        </Text>
      )}
      {error ? <Notice tone="error" message={error} /> : null}

      {mode === 'change' ? (
        <View style={[styles.confirm, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
          {alternatives.length ? (
            <ChoiceCards
              label="Choose a new time"
              value={choice}
              onChange={setChoice}
              disabled={Boolean(busy)}
              options={alternatives.map(slot => ({ value: slot.id, label: formatVisitSlot(slot), description: `${slot.desk_name}, ${slotNote(slot)}` }))}
            />
          ) : (
            <Text style={[styles.confirmText, { color: colors.navy }]}>No other offered time is available. Reply in the conversation to ask for another time.</Text>
          )}
          <Text style={[styles.confirmText, { color: colors.textSecondary }]}>Your current time stays booked unless the new time is confirmed.</Text>
          <View style={styles.actions}>
            <ActionButton label="Keep current time" variant="secondary" size="sm" onPress={() => { setMode('idle'); setChoice(''); }} disabled={Boolean(busy)} />
            {alternatives.length ? <ActionButton label="Move my booking" size="sm" onPress={() => { void run('change'); }} loading={busy === 'change'} disabled={!choice || Boolean(busy)} /> : null}
          </View>
        </View>
      ) : mode === 'cancel' ? (
        <View style={[styles.confirm, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.confirmText, { color: colors.navy }]}>
            {viewer === 'student'
              ? 'Cancel this booking? The place is released. Your request stays open, so you can choose another time or reply to CAS staff.'
              : 'Cancel the student’s booking? The place is released and the student is told to choose another time.'}
          </Text>
          <View style={styles.actions}>
            <ActionButton label="Keep booking" variant="secondary" size="sm" onPress={() => setMode('idle')} disabled={Boolean(busy)} />
            <ActionButton label="Cancel booking" size="sm" onPress={() => { void run('cancel'); }} loading={busy === 'cancel'} />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          {canCheckIn ? (
            <ActionButton
              label={viewer === 'student' ? 'Check in' : 'Check in student'}
              icon={{ ios: 'checkmark.circle', android: 'how_to_reg', web: 'how_to_reg' }}
              onPress={() => { void run('check_in'); }}
              loading={busy === 'check_in'}
            />
          ) : null}
          {viewer === 'student' ? <ActionButton label="Change time" variant="secondary" size="sm" onPress={() => setMode('change')} /> : null}
          <ActionButton label="Cancel booking" variant="ghost" size="sm" onPress={() => setMode('cancel')} />
        </View>
      )}
    </View>
  );
}

const MINUTES = [{ value: '15', label: '15 min' }, { value: '30', label: '30 min' }, { value: '45', label: '45 min' }, { value: '60', label: '1 hour' }] as const;
const PLACES = [{ value: '1', label: '1 student' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '5', label: '5' }] as const;

function shortSlotLabel(slot: VisitSlot): string {
  const start = new Date(slot.starts_at);
  const day = start.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = start.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${day}, ${time}, ${slot.desk_name.replace('CAS Advising ', '')} (${slotNote(slot)})`;
}

/** Staff: why, what to bring, where to go and which times to offer. Times can be added here. */
function OfficeVisitForm({ ticketId, initial, onCancel, onSent }: {
  ticketId: string;
  initial: { reason: string; bring: string; location: string; slotIds: string[] } | null;
  onCancel: () => void;
  onSent: (next: OfficeVisitState) => Promise<void>;
}) {
  const { colors } = useAppTheme();
  const [reason, setReason] = useState(initial?.reason ?? '');
  const [bring, setBring] = useState(initial?.bring ?? '');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [selected, setSelected] = useState<string[]>(initial?.slotIds ?? []);
  const [slots, setSlots] = useState<VisitSlot[]>([]);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ reason?: string; location?: string; slots?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const reasonRef = useRef<TextInput>(null);
  const locationRef = useRef<TextInput>(null);
  const pressKey = useRef<string | null>(null);

  const loadSlots = useCallback(async () => {
    try {
      setSlots(await listAppointmentSlots());
      setSlotsError(null);
    } catch (cause) {
      setSlotsError(describeError(cause, 'Visit times could not be loaded.'));
    }
  }, []);
  useEffect(() => { void loadSlots(); }, [loadSlots]);

  const offerable = slots.filter(slot => bookable(slot) || selected.includes(slot.id));
  const toggle = (id: string) => setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);

  async function send() {
    if (sending) return;
    const next: typeof errors = {};
    if (reason.trim().length < 10) next.reason = 'Explain why the visit is needed (at least 10 characters).';
    if (location.trim().length < 3) next.location = 'Say where the student should go.';
    if (!selected.length) next.slots = 'Offer at least one time.';
    setErrors(next);
    if (next.reason) { reasonRef.current?.focus(); return; }
    if (next.location) { locationRef.current?.focus(); return; }
    if (next.slots) return;
    pressKey.current ??= randomUuid();
    setSending(true); setError(null);
    try {
      const result = await requestOfficeVisit({ ticketId, reason: reason.trim(), bring: bring.trim(), location: location.trim(), slotIds: selected, requestKey: pressKey.current });
      pressKey.current = null;
      await onSent(result);
    } catch (cause) {
      pressKey.current = null;
      setError(describeError(cause, 'The office visit was not requested. Your text is kept; try again.'));
      void loadSlots();
    } finally {
      setSending(false);
    }
  }

  return (
    <View style={[styles.section, styles.arrives]}>
      <TextField
        label="Why the visit is needed"
        inputRef={reasonRef}
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={1000}
        placeholder="For example: we need to check the original form with you."
        error={errors.reason}
      />
      <TextField label="What to bring (optional)" value={bring} onChangeText={setBring} maxLength={500} placeholder="For example: your school ID and the signed form." />
      <TextField label="Where to go" inputRef={locationRef} value={location} onChangeText={setLocation} maxLength={200} placeholder="For example: CAS Office, ground floor" error={errors.location} />
      <View style={styles.fieldBlock}>
        <Text style={[styles.label, { color: colors.navy }]}>Times to offer</Text>
        {slotsError ? <Notice tone="error" message={slotsError} action={{ label: 'Try again', onPress: () => { void loadSlots(); } }} /> : null}
        {offerable.length ? (
          <CheckChips label="Times to offer" values={selected} onToggle={toggle} options={offerable.map(slot => ({ value: slot.id, label: shortSlotLabel(slot) }))} />
        ) : (
          <Text style={[styles.meta, { color: colors.textSecondary }]}>No upcoming times yet. Add one below.</Text>
        )}
        {errors.slots ? <FieldError message={errors.slots} /> : null}
      </View>
      <AddSlot onAdded={async slot => { await loadSlots(); setSelected(current => current.includes(slot.id) ? current : [...current, slot.id]); setErrors(current => ({ ...current, slots: undefined })); }} />
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.actions}>
        <ActionButton label="Send to student" onPress={() => { void send(); }} loading={sending} />
        <ActionButton label="Cancel" variant="ghost" onPress={onCancel} disabled={sending} />
      </View>
    </View>
  );
}

/** Staff: add one bookable time at a desk. The server checks office hours and the lunch break. */
function AddSlot({ onAdded }: { onAdded: (slot: VisitSlot) => Promise<void> }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [desks, setDesks] = useState<{ id: number; name: string }[]>([]);
  const [deskId, setDeskId] = useState('');
  const [startsAt, setStartsAt] = useState(() => {
    const next = new Date(); next.setDate(next.getDate() + 1); next.setHours(9, 0, 0, 0);
    return toLocalInputValue(next);
  });
  const [minutes, setMinutes] = useState<(typeof MINUTES)[number]['value']>('30');
  const [places, setPlaces] = useState<(typeof PLACES)[number]['value']>('1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || desks.length) return;
    void supabase.from('advising_desks').select('id, name').eq('is_active', true).order('sort_order')
      .then(({ data }) => {
        const list = (data as { id: number; name: string }[] | null) ?? [];
        setDesks(list);
        setDeskId(current => current || String(list[0]?.id ?? ''));
      });
  }, [desks.length, open]);

  async function add() {
    const start = fromLocalInputValue(startsAt);
    if (!start) { setError('Enter the date and start time, for example 2026-12-07 10:00.'); return; }
    if (!deskId) { setError('Choose a desk.'); return; }
    setSaving(true); setError(null);
    try {
      const slot = await addAppointmentSlot(Number(deskId), start, Number(minutes), Number(places));
      await onAdded(slot);
      showToast(slot.existing ? 'That time already exists and is selected.' : 'Time added and selected.');
    } catch (cause) {
      setError(describeError(cause, 'The time was not added. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return <ActionButton label="Add a time" variant="ghost" size="sm" flush icon={{ ios: 'plus', android: 'add', web: 'add' }} onPress={() => setOpen(true)} style={styles.start} />;
  }
  return (
    <View style={[styles.confirm, styles.arrives, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
      <Text style={[styles.label, { color: colors.navy }]}>Add a time</Text>
      {desks.length > 1 ? <FilterChips label="Desk" value={deskId} onChange={setDeskId} options={desks.map(desk => ({ value: String(desk.id), label: desk.name }))} /> : null}
      <DateTimeField label="Starts" value={startsAt} onChange={setStartsAt} hint="Office hours, outside the lunch break." />
      <FilterChips label="Length" value={minutes} onChange={setMinutes} options={MINUTES} />
      <FilterChips label="Students per time" value={places} onChange={setPlaces} options={PLACES} />
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.actions}>
        <ActionButton label="Add time" variant="secondary" size="sm" onPress={() => { void add(); }} loading={saving} />
        <ActionButton label="Close" variant="ghost" size="sm" onPress={() => setOpen(false)} disabled={saving} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  arrives: ARRIVES,
  card: { gap: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
  title: { fontFamily: Fonts.sans, fontSize: 19, lineHeight: 26, fontWeight: '600' },
  meta: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, maxWidth: ReadableWidth },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  section: { gap: 12 },
  fieldBlock: { gap: Spacing.two },
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  slotList: { gap: 4 },
  slotLine: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  confirmation: { borderLeftWidth: 4, borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 12, gap: 2 },
  when: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 24, fontWeight: '700' },
  whenTime: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600' },
  confirmationRows: { marginTop: Spacing.two },
  confirm: { borderWidth: 1, borderRadius: Radius.control, padding: 14, gap: 12 },
  confirmText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: ReadableWidth },
});
