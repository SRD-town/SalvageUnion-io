/**
 * Entity photos in R2 (`PHOTOS`): the `upload` kind of `PhotoSchema`
 * (`game-domain/schemas/photo`).
 *
 *   - `POST /__photos` → a signed-in player's photo, its body the file. One
 *     the client prepared (`lib/photos/uploadPhoto.ts`) is a WebP or JPEG far
 *     under the ceiling; anything else is refused before it is stored. The
 *     answer is `{ storageId, url }`, the key and where it is served.
 *   - `GET /__photos/:key` → the file, cached for a year: a key is never
 *     reused, so a new photo is a new address.
 *
 * Nothing here writes an entity: the body change goes through the entity's
 * own write. Nothing yet deletes a file no entity holds.
 *
 * What a photo may be, its key and how it is served are the kit's
 * (`kithtown/worker/photos`, shared with Duality Town's portraits): the
 * declared type must match the file's first bytes, and the body is read
 * against the ceiling as it streams.
 */

import type { PhotoBucket as KitPhotoBucket } from 'kithtown/worker/photos'
import { newPhotoKey, putPhoto, readPhoto, servePhoto } from 'kithtown/worker/photos'
import { PHOTOS_PATH } from '../lib/sharing/paths'
import type { Identity } from './auth/index'
import { identityOf } from './auth/index'
import type { SharedDb } from './shared/db'
import { crossOrigin, decodeSegment, REFUSALS } from './shared/refusals'

/** The slice of an R2 binding this uses. */
export type PhotoBucket = KitPhotoBucket

export type PhotosEnv = {
  SHARED: SharedDb
  ADMIN_DISCORD_IDS?: string
  DISCORD_CLIENT_ID?: string
  PHOTOS?: PhotoBucket
}

/** A photo's ceiling. The client scales to 1600px first, which lands far under it. */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024

/**
 * A key this route minted (a UUID and its type's extension), or a pre-4.5
 * photo's Convex `_storage` id it was copied under: nothing a path could
 * escape with.
 */
const KEY = /^(?:[0-9a-f-]{36}\.(?:webp|jpg|png)|[0-9a-z]{20,40})$/

type Identify = (request: Request, env: PhotosEnv) => Promise<Identity | null>

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json;charset=UTF-8', 'cache-control': 'no-store' },
  })
}

export function isPhotosPath(pathname: string): boolean {
  return pathname === PHOTOS_PATH || pathname.startsWith(`${PHOTOS_PATH}/`)
}

export async function servePhotos(
  request: Request,
  env: PhotosEnv,
  identify: Identify = identityOf,
  newKey: () => string = () => crypto.randomUUID()
): Promise<Response> {
  const bucket = env.PHOTOS
  if (bucket === undefined) return json(503, { refusal: REFUSALS.photosUnset })
  const url = new URL(request.url)

  if (request.method === 'POST' && url.pathname === PHOTOS_PATH) {
    if (crossOrigin(request, env.DISCORD_CLIENT_ID))
      return json(403, { refusal: REFUSALS.crossOrigin })
    const who = await identify(request, env)
    if (who === null) return json(401, { refusal: REFUSALS.signIn })
    const photo = await readPhoto(request, MAX_PHOTO_BYTES)
    if (photo === null) return refusedPhoto()
    const key = newPhotoKey(photo, newKey)
    await putPhoto(bucket, key, photo, who.discordId)
    return json(200, { storageId: key })
  }

  const key = decodeSegment(url.pathname.slice(PHOTOS_PATH.length + 1))
  if (request.method !== 'GET' || key === null || !KEY.test(key))
    return json(404, { refusal: REFUSALS.notFound })
  return (await servePhoto(bucket, key)) ?? json(404, { refusal: REFUSALS.notFound })
}

/** What the player reads when the file is not one the site takes. */
function refusedPhoto(): Response {
  return json(415, { refusal: REFUSALS.notAPhoto })
}
