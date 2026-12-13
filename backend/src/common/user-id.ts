import { type } from 'arktype'

/** A mock user id: users are not managed, so any short non-empty string is accepted. */
export const UserId = type('string.trim').to('1 <= string <= 64')
