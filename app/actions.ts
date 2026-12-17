'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { collectAll, collectSource } from '@/lib/collect.ts';
import { addSource, blockHost, deletePosting, getSource, removeSource, setSourceEnabled, unblockHost, upsertPostings, type SourceKind } from '@/lib/db.ts';
import { checkPublicUrl } from '@/lib/safe-url.ts';
import { isAdmin, logIn, logOut } from '@/lib/admin.ts';
import { SCHOOLS, KNOWN_BOARDS } from '@/lib/schools.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { cleanTitle, isCategory, isFollowUp, seriesKey, validIso } from '@/lib/text.ts';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const back = (path: string, msg: string, ok = true) =>
  redirect(`${path}?${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
/** Everything below that changes sources or data needs the admin password. */
async function guard() {
  if (!(await isAdmin())) redirect('/admin?err=' + encodeURIComponent('관리자만 할 수 있어요. 먼저 로그인해 주세요.'));
}

export async function adminLogIn(form: FormData) {
  if (await logIn(str(form, 'password'))) back('/sources', '관리자로 로그인했어요');
  back('/admin', '비밀번호가 맞지 않아요', false);
}
export async function adminLogOut() {
  await logOut();
  back('/admin', '로그아웃했어요');
}

export async function chooseSchool(form: FormData) {
  const id = str(form, 'school');
  const jar = await cookies();
  if (SCHOOLS.some((s) => s.id === id)) jar.set('school', id, { maxAge: 60 * 60 * 24 * 365, path: '/' });
  else jar.delete('school');
  revalidatePath('/', 'layout');
  back('/school', id ? '학교를 선택했어요' : '학교 선택을 해제했어요');
}

export async function addBoard(form: FormData) {
  await guard();
  await ensureDefaults();
  const schoolId = str(form, 'schoolId') || null;
  const category = str(form, 'category');
  const kind = str(form, 'kind') as SourceKind;
  const path = schoolId ? '/school' : '/sources';
  try {
    const url = await checkPublicUrl(str(form, 'url'));
    if (!isCategory(category)) throw new Error('분류를 골라 주세요');
    if (kind !== 'rss' && kind !== 'html') throw new Error('형식을 골라 주세요');
    const pages = Math.min(Math.max(Number(str(form, 'pages')) || 1, 1), 30);
    const id = await addSource({
      name: str(form, 'name') || url.hostname,
      kind,
      url: url.toString(),
      category,
      schoolId,
      pageParam: str(form, 'pageParam') || null,
      pages,
    });
    const r = await collectSource((await getSource(id))!);
    revalidatePath('/', 'layout');
    back(path, `게시판을 연결했어요. ${r.status}`, r.ok);
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
    back(path, (e as Error).message, false);
  }
}

export async function addKnownBoards(form: FormData) {
  await guard();
  const schoolId = str(form, 'schoolId');
  for (const b of KNOWN_BOARDS[schoolId] || [])
    await addSource({ pages: 5, ...b, kind: 'html', schoolId });
  revalidatePath('/', 'layout');
  back('/school', '추천 게시판을 연결했어요. "지금 수집"을 눌러 공지를 가져오세요.');
}

export async function toggleSource(form: FormData) {
  await guard();
  await setSourceEnabled(Number(str(form, 'id')), str(form, 'enabled') === '1');
  revalidatePath('/', 'layout');
}
export async function deleteSource(form: FormData) {
  await guard();
  await removeSource(Number(str(form, 'id')));
  revalidatePath('/', 'layout');
}

export async function runCollect(form: FormData) {
  await guard();
  await ensureDefaults();
  const id = Number(str(form, 'id'));
  const path = str(form, 'from') || '/school';
  if (id) {
    const s = await getSource(id);
    const r = s ? await collectSource(s) : null;
    revalidatePath('/', 'layout');
    back(path, r ? `${s!.name}: ${r.status}` : '출처를 찾을 수 없어요', !!r?.ok);
  }
  const all = await collectAll();
  revalidatePath('/', 'layout');
  back(path, `수집 완료: ${all.map((r) => `${r.source} ${r.ok ? r.found + '건' : '실패'}`).join(', ')}`);
}

export async function addManual(form: FormData) {
  await guard();
  // A person copied this link by hand, so Linkareer pages are fine here.
  let url: string;
  try {
    url = (await checkPublicUrl(str(form, 'url'), { forCollecting: false })).toString();
  } catch (e) {
    return back('/sources', (e as Error).message, false);
  }
  const title = cleanTitle(str(form, 'title'));
  const category = str(form, 'category');
  const d = (k: string) => (validIso(str(form, k)) ? str(form, k) : null);
  if (!title || !isCategory(category)) back('/sources', '제목과 분류를 입력해 주세요', false);
  const postedAt = d('postedAt') || d('applyStart');
  if (!postedAt && !d('applyEnd')) back('/sources', '게시일이나 마감일 중 하나는 넣어 주세요', false);
  await upsertPostings([
    {
      sourceId: null,
      sourceName: str(form, 'sourceName') || '직접 등록',
      schoolId: null,
      title,
      url,
      category: category as never,
      seriesKey: seriesKey(title),
      postedAt,
      applyStart: d('applyStart'),
      applyEnd: d('applyEnd'),
      organizer: str(form, 'organizer') || null,
      followUp: isFollowUp(title),
      manual: true,
    },
  ]);
  revalidatePath('/', 'layout');
  back('/sources', '공고를 등록했어요');
}

export async function removeManual(form: FormData) {
  await guard();
  await deletePosting(Number(str(form, 'id')));
  revalidatePath('/', 'layout');
}

export async function excludeSite(form: FormData) {
  await guard();
  const raw = str(form, 'host');
  let host: string;
  try {
    host = new URL(/^https?:\/\//.test(raw) ? raw : 'https://' + raw).hostname;
  } catch {
    return back('/policy', '사이트 주소를 확인해 주세요', false);
  }
  const removed = await blockHost(host, str(form, 'reason') || '사이트 운영자 요청');
  revalidatePath('/', 'layout');
  back('/policy', `${host}을(를) 수집에서 제외하고 모은 공고 ${removed}건을 지웠어요`);
}
export async function includeSite(form: FormData) {
  await guard();
  await unblockHost(str(form, 'host'));
  revalidatePath('/', 'layout');
  back('/policy', '수집 제외를 풀었어요');
}
