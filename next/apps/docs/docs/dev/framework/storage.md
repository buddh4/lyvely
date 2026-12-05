# Files & Storage

Lyvely provides a storage abstraction to manage files, such as avatars and other uploads. Files are stored by key in a
`FileStorage`, which keeps them on the local disk by default and can be replaced, e.g. by object storage.

## File Upload

Procedures accept files as input with zod's `z.file()`, which also validates their size and type. Clients send them
as regular `File` objects, e.g. from a file input:

```typescript title=src/modules/polls/server.ts
setCover: contentProcedure(PollType, 'write', {
  file: z.file().max(2 * 1024 * 1024).mime(['image/jpeg', 'image/png', 'image/webp']),
}).handler(async ({ context, input }) => {
  const data = new Uint8Array(await input.file.arrayBuffer());
  await context.platform.storage.put(`polls/covers/${context.content.id}`, data, { contentType: input.file.type });
}),
```

```typescript
await usePollsClient().setCover({ wid, cid, file: input.files[0] });
```

:::warning
The type a client declares for a file is not checked against its content. If a file is served to other users, check
its first bytes as well, as the avatar upload does for images.
:::

## FileStorage

The storage of the platform is available as `context.platform.storage` and provides the following functions:

| Function                           | Description                                                                        |
|------------------------------------|------------------------------------------------------------------------------------|
| `put(key, data, { contentType })`  | Stores a file, replacing an existing file with the same key.                       |
| `get(key)`                         | Returns the content of a file, or `undefined` if there is none.                   |
| `delete(key)`                      | Deletes a file, if it exists.                                                      |

Keys consist of segments of letters, digits, `-` and `_`, separated by `/`, e.g. `avatars/<id>`. Prefix the keys of
your module with its id, e.g. `polls/covers/<cid>`, so that they don't collide with the keys of other modules.

Files are not tied to database rows. Delete the files of your module when the data they belong to is deleted, e.g. in
a handler of `ContentDeletedEvent`.

### Local Storage

By default, files are stored by `LocalFileStorage` in the folder `.data/files`, relative to the working directory of the
server. Change it with the `storage.dir` configuration:

```typescript
createLyvelyServer({
  // Other options...
  config: { storage: { dir: '/var/lib/lyvely/files' } },
});
```

### Custom Storage

To store files elsewhere, e.g. in object storage, implement the `FileStorage` interface and pass it to the `storage`
option of `createLyvelyServer`. One storage is used for all files; with object storage, it usually corresponds to one
bucket, and keys are object keys:

```typescript
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { FileStorage, PutFileOptions } from '@lyvely/core/server';

export class S3FileStorage implements FileStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string
  ) {}

  async put(key: string, data: Uint8Array, { contentType }: PutFileOptions) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType }));
  }

  async get(key: string) {
    try {
      const object = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return object.Body?.transformToByteArray();
    } catch (error) {
      if (error instanceof NoSuchKey) return undefined;
      throw error;
    }
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

createLyvelyServer({
  // Other options...
  storage: new S3FileStorage(new S3Client({ region: 'eu-central-1' }), 'lyvely-files'),
});
```

## Avatars

Users, workspaces and memberships can have an avatar, which is uploaded with `account.setAvatar`,
`workspaces.setAvatar` and `workspaces.setMembershipAvatar`. Avatars must be JPEG, PNG or WebP images of up to 1 MB,
and are checked by their first bytes. The server serves them at `GET /avatars/<id>`, where the id is the id of the user,
workspace or membership. Clients add the time of the upload as the `v` query parameter, so that browsers can cache
avatars permanently.
