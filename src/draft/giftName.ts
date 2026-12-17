export const giftNameLimit = 80
export function validGiftName(input: string) {
  const text = input.trim()
  return (
    text.length > 0 &&
    Array.from(text).length <= giftNameLimit &&
    !/[\p{Cc}\p{Cs}]/u.test(text)
  )
}

// Match server trimming before applying the limit. Preserve spaces while typing.
export function limitGiftName(input: string) {
  if (Array.from(input).length <= giftNameLimit) return input
  return Array.from(input.trimStart()).slice(0, giftNameLimit).join('')
}
