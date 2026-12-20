import request from 'supertest';
import type { App } from 'supertest/types';

import { SystemRole } from '../../src/common/enums/role.enum';
import { bearer, createStaff, type StaffAccount } from '../utils/fixtures';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

/** Smallest byte patterns the upload type detection recognises. */
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
const MP4 = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypisom', 'latin1'),
  Buffer.alloc(256, 7),
]);
const PDF = Buffer.concat([
  Buffer.from('%PDF-1.4\n', 'latin1'),
  Buffer.alloc(64, 0x20),
  Buffer.from('\n%%EOF\n'),
]);
const WEBM = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84]),
  Buffer.from('webm', 'latin1'),
  Buffer.alloc(128, 3),
]);

/**
 * Photo and video galleries: video uploads, the temple gallery (temple,
 * facilities, policies; order, cover, visibility) and event galleries, over HTTP with real storage
 * (STORAGE_LOCAL_ROOT=storage-test).
 */
describe('Media galleries (e2e)', () => {
  let testApp: TestApp;
  let server: App;
  let admin: StaffAccount;

  beforeAll(async () => {
    testApp = await createTestApp();
    server = testApp.app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await truncateAll(testApp.sequelize);
    admin = await createStaff(testApp, [SystemRole.Admin]);
  });

  afterAll(() => testApp.close());

  const auth = () => ({ Authorization: bearer(admin) });

  function upload(
    path: 'media' | 'media/videos',
    bytes: Buffer,
    filename: string,
    title?: string,
  ) {
    const req = request(server)
      .post(`/api/v1/admin/${path}`)
      .set(auth())
      .attach('file', bytes, filename);
    return title ? req.field('title', title) : req;
  }

  async function uploadImage(title?: string): Promise<string> {
    const res = await upload('media', PNG, 'photo.png', title).expect(201);
    expect(res.body.data.kind).toBe('IMAGE');
    return res.body.data.id as string;
  }

  async function uploadVideo(
    bytes = MP4,
    filename = 'clip.mp4',
    title?: string,
  ): Promise<string> {
    const res = await upload('media/videos', bytes, filename, title).expect(
      201,
    );
    expect(res.body.data.kind).toBe('VIDEO');
    return res.body.data.id as string;
  }

  describe('video uploads', () => {
    it('accepts MP4 and WebM by content, and serves them with Range support', async () => {
      const mp4 = await upload(
        'media/videos',
        MP4,
        'darshan.mp4',
        'Morning darshan',
      ).expect(201);
      expect(mp4.body.data).toMatchObject({
        kind: 'VIDEO',
        contentType: 'video/mp4',
        title: 'Morning darshan',
      });
      const webm = await upload('media/videos', WEBM, 'aarti.webm').expect(201);
      expect(webm.body.data.contentType).toBe('video/webm');

      const partial = await request(server)
        .get(mp4.body.data.url as string)
        .set('Range', 'bytes=0-11')
        .expect(206);
      expect(partial.headers['content-type']).toBe('video/mp4');
      expect(
        Buffer.from(partial.body as Buffer)
          .subarray(4, 8)
          .toString('latin1'),
      ).toBe('ftyp');

      const library = await request(server)
        .get('/api/v1/admin/media?kind=VIDEO')
        .set(auth())
        .expect(200);
      expect(library.body.data).toHaveLength(2);
    });

    it('refuses the wrong file type on each endpoint (415) and needs media.upload', async () => {
      await upload('media/videos', PNG, 'not-a-video.mp4').expect(415);
      await upload('media', MP4, 'not-an-image.png').expect(415);
      await upload(
        'media/videos',
        Buffer.from('plain text, not a video'),
        'x.mp4',
      ).expect(415);

      await request(server)
        .post('/api/v1/admin/media/videos')
        .attach('file', MP4, 'clip.mp4')
        .expect(401);
      // An account without any role (no media.upload).
      const noRole = await createStaff(testApp, []);
      await request(server)
        .post('/api/v1/admin/media/videos')
        .set('Authorization', bearer(noRole))
        .attach('file', MP4, 'clip.mp4')
        .expect(403);
    });
  });

  describe('temple gallery', () => {
    async function publishedTemple(): Promise<{ id: string; slug: string }> {
      const created = await request(server)
        .post('/api/v1/admin/temples')
        .set(auth())
        .send({
          name: 'Gallery Temple',
          addressLine1: 'Ghat road',
          city: 'Varanasi',
          state: 'Uttar Pradesh',
          country: 'India',
        })
        .expect(201);
      const temple = created.body.data as {
        id: string;
        slug: string;
        publicationStatus: string;
      };
      expect(temple.publicationStatus).toBe('PUBLISHED');
      return temple;
    }

    it('shows photos and videos on the temple, its facilities and its policies; public page groups them', async () => {
      const temple = await publishedTemple();
      const catalogue = await request(server)
        .get('/api/v1/admin/facilities')
        .set(auth())
        .expect(200);
      const facilityId = (
        catalogue.body.data as Array<{ id: string; isActive: boolean }>
      ).find((f) => f.isActive)!.id;
      const link = await request(server)
        .post(`/api/v1/admin/temples/${temple.id}/facilities`)
        .set(auth())
        .send({ facilityId, availabilityStatus: 'ACTIVE' })
        .expect(201);
      const policy = await request(server)
        .post(`/api/v1/admin/temples/${temple.id}/policies`)
        .set(auth())
        .send({
          title: 'Dress code',
          description: 'Traditional attire',
          policyCategory: 'DRESS_CODE',
          status: 'ACTIVE',
        })
        .expect(201);
      const templeFacilityId = link.body.data.id as string;
      const templePolicyId = policy.body.data.id as string;

      const cover = await uploadImage('Gopuram at sunrise');
      const tour = await uploadVideo();
      const hall = await uploadImage();
      const dressVideo = await uploadVideo();

      const add = (body: Record<string, unknown>) =>
        request(server)
          .post(`/api/v1/admin/temples/${temple.id}/media`)
          .set(auth())
          .send(body);
      await add({
        mediaId: tour,
        displayOrder: 2,
        caption: 'Temple tour',
      }).expect(201);
      await add({ mediaId: cover, displayOrder: 1 }).expect(201);
      await add({
        mediaId: hall,
        templeFacilityId,
        caption: 'Inside the hall',
      }).expect(201);
      const policyItem = await add({
        mediaId: dressVideo,
        templePolicyId,
      }).expect(201);
      expect(policyItem.body.data).toMatchObject({
        kind: 'VIDEO',
        templePolicyId,
        templeFacilityId: null,
      });

      // Same file twice on the same target: 409. Facility and policy together: 422.
      await add({ mediaId: cover }).expect(409);
      await add({ mediaId: cover, templeFacilityId, templePolicyId }).expect(
        422,
      );
      // A facility of another temple, or a non-library id: 404 / 422.
      await add({
        mediaId: cover,
        templeFacilityId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      }).expect(404);
      await add({ mediaId: '7c9e6679-7425-40de-944b-e07fc1f90ae7' }).expect(
        422,
      );

      const page = await request(server)
        .get(`/api/v1/temples/${temple.slug}`)
        .expect(200);
      const data = page.body.data as {
        gallery: Array<{
          mediaId: string;
          kind: string;
          caption: string | null;
          url: string;
        }>;
        facilities: Array<{ id: string; media: Array<{ mediaId: string }> }>;
        policies: Array<{
          id: string;
          media: Array<{ mediaId: string; kind: string }>;
        }>;
      };
      expect(
        data.gallery.map((item) => [item.mediaId, item.kind, item.caption]),
      ).toEqual([
        [cover, 'IMAGE', 'Gopuram at sunrise'], // falls back to the file title
        [tour, 'VIDEO', 'Temple tour'],
      ]);
      expect(data.gallery[1].url).toMatch(/\/api\/v1\/media\/.+\/file$/);
      expect(
        data.facilities
          .find((f) => f.id === templeFacilityId)!
          .media.map((m) => m.mediaId),
      ).toEqual([hall]);
      expect(data.policies.find((p) => p.id === templePolicyId)!.media).toEqual(
        [expect.objectContaining({ mediaId: dressVideo, kind: 'VIDEO' })],
      );

      // Admin list has all four; moving an item and removing a facility work as expected.
      const all = await request(server)
        .get(`/api/v1/admin/temples/${temple.id}/media`)
        .set(auth())
        .expect(200);
      expect(all.body.data).toHaveLength(4);
      const coverItem = (
        all.body.data as Array<{ id: string; mediaId: string }>
      ).find((i) => i.mediaId === cover)!;
      await request(server)
        .patch(`/api/v1/admin/temples/${temple.id}/media/${coverItem.id}`)
        .set(auth())
        .send({ templeFacilityId, caption: 'Hall entrance' })
        .expect(200);
      await request(server)
        .delete(
          `/api/v1/admin/temples/${temple.id}/facilities/${templeFacilityId}`,
        )
        .set(auth())
        .expect(200);
      const after = await request(server)
        .get(`/api/v1/admin/temples/${temple.id}/media`)
        .set(auth())
        .expect(200);
      expect(
        (after.body.data as Array<{ mediaId: string }>)
          .map((i) => i.mediaId)
          .sort(),
      ).toEqual([dressVideo, tour].sort());

      // A file in a gallery cannot be deleted from the library; once removed it can.
      await request(server)
        .delete(`/api/v1/admin/media/${tour}`)
        .set(auth())
        .expect(409);
      const tourItem = (
        after.body.data as Array<{ id: string; mediaId: string }>
      ).find((i) => i.mediaId === tour)!;
      await request(server)
        .delete(`/api/v1/admin/temples/${temple.id}/media/${tourItem.id}`)
        .set(auth())
        .expect(200);
      await request(server)
        .delete(`/api/v1/admin/media/${tour}`)
        .set(auth())
        .expect(200);
    });

    it('is one gallery: any photo or video, reordered, hidden, and used as the cover', async () => {
      const temple = await publishedTemple();
      const path = `/api/v1/admin/temples/${temple.id}/media`;
      const manager = await createStaff(testApp, [SystemRole.ProjectManager]);
      const add = async (mediaId: string, who = admin) =>
        (
          await request(server)
            .post(path)
            .set('Authorization', bearer(who))
            .send({ mediaId })
            .expect(201)
        ).body.data as { id: string };
      const site = await uploadImage('Foundation work');
      const items = [
        await add(await uploadImage('Temple front')),
        await add(site, manager),
        await add(await uploadVideo()),
      ];
      const publicGallery = async () =>
        (
          (
            await request(server)
              .get(`/api/v1/temples/${temple.slug}`)
              .expect(200)
          ).body.data.gallery as Array<{ id: string }>
        ).map((item) => item.id);
      const ids = items.map((item) => item.id);
      // New items go to the end.
      expect(await publicGallery()).toEqual(ids);

      const reorder = (itemIds: string[]) =>
        request(server).put(`${path}/order`).set(auth()).send({ itemIds });
      await reorder(ids.slice(1)).expect(422);
      await reorder([...ids].reverse()).expect(200);
      expect(await publicGallery()).toEqual([...ids].reverse());

      await request(server)
        .patch(`${path}/${ids[2]}`)
        .set(auth())
        .send({ isPublic: false })
        .expect(200);
      expect(await publicGallery()).toEqual([ids[1], ids[0]]);

      await request(server)
        .patch(`/api/v1/admin/temples/${temple.id}`)
        .set(auth())
        .send({ mainImageMediaId: site })
        .expect(200);

      // No types, milestones or documents any more.
      for (const extra of [{ mediaType: 'PROGRESS' }, { milestoneId: site }])
        await request(server)
          .post(path)
          .set(auth())
          .send({ mediaId: site, ...extra })
          .expect(400);
      const pdf = await request(server)
        .post('/api/v1/admin/media/documents')
        .set(auth())
        .attach('file', PDF, 'plan.pdf')
        .expect(201);
      await request(server)
        .post(path)
        .set(auth())
        .send({ mediaId: pdf.body.data.id as string })
        .expect(422);
    });

    it('keeps gallery changes behind their permissions', async () => {
      const temple = await publishedTemple();
      const image = await uploadImage();
      await request(server)
        .post(`/api/v1/admin/temples/${temple.id}/media`)
        .send({ mediaId: image })
        .expect(401);
      const accountant = await createStaff(testApp, [SystemRole.Accountant]);
      await request(server)
        .post(`/api/v1/admin/temples/${temple.id}/media`)
        .set('Authorization', bearer(accountant))
        .send({ mediaId: image })
        .expect(403);
    });
  });

  describe('event gallery', () => {
    it('accepts photos and videos, but not documents or the same file twice', async () => {
      const created = await request(server)
        .post('/api/v1/admin/events')
        .set(auth())
        .send({
          title: 'Ram Navami Utsav',
          startDateTime: new Date(Date.now() + 10 * 86_400_000).toISOString(),
        })
        .expect(201);
      const eventId = created.body.data.id as string;
      const poster = await uploadImage('Utsav poster');
      const teaser = await uploadVideo();
      const addMedia = (body: Record<string, unknown>) =>
        request(server)
          .post(`/api/v1/admin/events/${eventId}/media`)
          .set(auth())
          .send(body);
      await addMedia({ mediaId: poster }).expect(201);
      await addMedia({ mediaId: teaser, caption: 'Teaser' }).expect(201);
      await addMedia({ mediaId: teaser }).expect(409);
      const pdf = await request(server)
        .post('/api/v1/admin/media/documents')
        .set(auth())
        .attach('file', PDF, 'plan.pdf')
        .expect(201);
      await addMedia({ mediaId: pdf.body.data.id as string }).expect(422);

      const page = await request(server)
        .get(`/api/v1/events/${created.body.data.slug as string}`)
        .expect(200);
      expect(page.body.data.media).toEqual([
        expect.objectContaining({ mediaId: poster, kind: 'IMAGE' }),
        expect.objectContaining({
          mediaId: teaser,
          kind: 'VIDEO',
          caption: 'Teaser',
        }),
      ]);
    });
  });
});
