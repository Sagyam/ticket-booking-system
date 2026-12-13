/** Mock users: the brief needs no auth, only someone to book as. */
export interface User {
  id: string
  name: string
}

export const USERS: User[] = [
  { id: 'user-ana', name: 'Ana Costa' },
  { id: 'user-kofi', name: 'Kofi Mensah' },
  { id: 'user-mei', name: 'Mei Tanaka' },
]

export function firstName(user: User): string {
  return user.name.split(' ')[0]!
}
