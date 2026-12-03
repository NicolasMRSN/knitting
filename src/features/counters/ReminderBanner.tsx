import type { Reminder } from './describeCounter'

interface ReminderBannerProps {
  readonly reminders: readonly Reminder[]
  readonly row: number
  readonly onAcknowledge: () => void
}

/** « Diminuer — 2 sur 5 » : le rappel des règles qui tombent sur ce rang, jusqu'à ce qu'on l'acquitte. */
export function ReminderBanner({ reminders, row, onAcknowledge }: ReminderBannerProps) {
  if (reminders.length === 0) return null
  return (
    <div className="reminder" role="status">
      <div>
        <strong>{reminders.map((reminder) => reminder.name).join(' + ')}</strong>
        <small>{`${reminders.map((reminder) => `${reminder.occurrence} sur ${reminder.of}`).join(' · ')} — rang ${row}`}</small>
      </div>
      <button type="button" onClick={onAcknowledge}>
        C'est fait
      </button>
    </div>
  )
}
