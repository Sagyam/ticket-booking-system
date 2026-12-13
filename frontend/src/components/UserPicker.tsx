import { firstName, USERS } from '../lib/users'

interface Props {
  value: string
  disabled: boolean
  onChange: (userId: string) => void
}

/** Mock sign-in: pick who is booking. Native radios, so arrow keys move between people. */
export function UserPicker({ value, disabled, onChange }: Props) {
  return (
    <div className="seg" role="radiogroup" aria-labelledby="seg-label">
      <span id="seg-label" className="seg__label">
        Booking as
      </span>
      <div className="seg__options">
        {USERS.map((user) => (
          <label key={user.id} className="seg__option" title={user.name}>
            <input
              type="radio"
              name="user"
              value={user.id}
              checked={value === user.id}
              disabled={disabled}
              onChange={() => onChange(user.id)}
            />
            <span>{firstName(user)}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
