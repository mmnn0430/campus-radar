'use server';
import { cookies } from 'next/headers';
import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { collectAll, collectSource } from '@/lib/collect.ts';
import { keyFor } from '@/lib/majors.ts';
import {
  addPersonalSource, addSource, blockHost, countOwned, countPersonal, deletePosting, getSource, ownsSource,
  releaseSource, removeSource, setSourceEnabled, shareSource, unblockHost, upsertPostings, type SourceKind,
  EVERYONE, muteWord, setMark, unmuteWord,
  addInterest, countSaved, interestsFor, isSavedStatus, removeInterest, save, unsave, updateSaved,
} from '@/lib/db.ts';
import { POSTINGS_TAG } from '@/lib/view.ts';
import { ensureMyId, myId } from '@/lib/me.ts';
import { PERSONAL } from '@/lib/policy.ts';
import { eunNeun } from '@/lib/josa.ts';
import { checkPublicUrl } from '@/lib/safe-url.ts';
import { isAdmin, logIn, logOut } from '@/lib/admin.ts';
import { SCHOOLS, KNOWN_BOARDS } from '@/lib/schools.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { cleanTitle, isCategory, isFollowUp, validIso } from '@/lib/text.ts';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
/** Shared data changed: clear the cached postings and re-render every page. */
function changed() {
  revalidateTag(POSTINGS_TAG);
  revalidatePath('/', 'layout');
}
/** Only a path on this site, so a form cannot send people elsewhere. */
const safeBack = (v: string, fallback = '/') => (/^\/(?!\/)[^\s]*$/.test(v) ? v : fallback);
const withFlash = (path: string, msg: string, ok = true) =>
  redirect(`${path}${path.includes('?') ? '&' : '?'}${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
const back = (path: string, msg: string, ok = true) =>
  redirect(`${path}?${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
/** Shared data (manual postings, exclusions, other people's boards) needs the admin password. */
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
  changed();
  back('/school', id ? '학교를 선택했어요' : '학교 선택을 해제했어요');
}

const rethrow = (e: unknown) => {
  if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
};
const minutesLeft = (lastRunAt: string | null) =>
  lastRunAt ? Math.ceil((PERSONAL.refreshGapMs - (Date.now() - Date.parse(lastRunAt))) / 60_000) : 0;

/**
 * Connects a board. The admin's boards are shared with everyone; anyone else
 * connects boards for themselves, up to a few per person.
 */
export async function addBoard(form: FormData) {
  await ensureDefaults();
  const admin = await isAdmin();
  const schoolId = str(form, 'schoolId') || null;
  const category = str(form, 'category');
  const kind = str(form, 'kind') as SourceKind;
  const path = schoolId ? '/school' : '/sources';
  try {
    const url = await checkPublicUrl(str(form, 'url'));
    if (!isCategory(category)) throw new Error('분류를 골라 주세요');
    if (kind !== 'rss' && kind !== 'html') throw new Error('형식을 골라 주세요');
    const board = {
      name: str(form, 'name').slice(0, 60) || url.hostname,
      kind,
      url: url.toString(),
      category,
      schoolId,
      pageParam: str(form, 'pageParam').slice(0, 30) || null,
      pages: Math.min(Math.max(Number(str(form, 'pages')) || 1, 1), admin ? 30 : PERSONAL.maxPages),
    };
    if (admin) {
      const r = await collectSource((await getSource(await addSource(board)))!);
      changed();
      return back(path, `모두가 보는 게시판으로 연결했어요. ${r.status}`, r.ok);
    }
    const me = await ensureMyId();
    if ((await countOwned(me)) >= PERSONAL.perPerson)
      throw new Error(`게시판은 한 사람당 ${PERSONAL.perPerson}개까지 연결할 수 있어요. 안 보는 게시판을 빼고 다시 연결해 주세요.`);
    if ((await countPersonal()) >= PERSONAL.total)
      throw new Error('지금은 새 게시판을 더 받을 수 없어요. 관리자에게 이 게시판을 모두에게 열어 달라고 요청해 주세요.');
    const { id, already } = await addPersonalSource(me, board);
    if (already === 'shared') return back(path, '이미 모두가 보는 게시판이에요. 따로 연결하지 않아도 공고가 보여요.');
    if (already === 'mine') return back(path, '이미 연결한 게시판이에요.');
    const s = (await getSource(id))!;
    if (minutesLeft(s.lastRunAt) > 0) {
      changed();
      return back(path, `게시판을 연결했어요. 다른 사람이 먼저 연결한 게시판이라 모아 둔 공고 ${s.lastCount ?? 0}건을 바로 보여 드려요.`);
    }
    const r = await collectSource(s);
    if (!r.ok) {
      // A board that cannot be read should not take up one of the person's slots.
      await releaseSource(me, id);
      changed();
      return back(path, `연결하지 못했어요. ${r.status.replace(/^실패: /, '')}`, false);
    }
    changed();
    back(path, `게시판을 연결했어요. ${r.status}`);
  } catch (e) {
    rethrow(e);
    back(path, (e as Error).message, false);
  }
}

/** The checked boards for a school are safe to fetch, so anyone can turn them on for everyone. */
export async function addKnownBoards(form: FormData) {
  const schoolId = str(form, 'schoolId');
  const known = KNOWN_BOARDS[schoolId] || [];
  for (const b of known) await addSource({ pages: 5, ...b, kind: 'html', schoolId });
  changed();
  back('/school', known.length ? '확인된 게시판을 연결했어요. 공고는 오늘 밤 자동으로 모여요.' : '이 학교는 확인된 게시판이 아직 없어요', !!known.length);
}

export async function toggleSource(form: FormData) {
  await guard();
  await setSourceEnabled(Number(str(form, 'id')), str(form, 'enabled') === '1');
  changed();
}
/** The admin deletes any board; anyone else takes their own personal board off their list. */
export async function deleteSource(form: FormData) {
  const id = Number(str(form, 'id'));
  const path = str(form, 'from') || '/school';
  if (await isAdmin()) await removeSource(id);
  else {
    const me = await myId();
    if (!me || !(await ownsSource(me, id))) return back(path, '내가 연결한 게시판만 뺄 수 있어요', false);
    await releaseSource(me, id);
  }
  changed();
  back(path, '게시판을 뺐어요');
}
export async function shareBoard(form: FormData) {
  await guard();
  await shareSource(Number(str(form, 'id')));
  changed();
  back(str(form, 'from') || '/admin', '이제 모두가 이 게시판의 공고를 봐요');
}

export async function runCollect(form: FormData) {
  await ensureDefaults();
  const admin = await isAdmin();
  const id = Number(str(form, 'id'));
  const path = str(form, 'from') || '/school';
  if (id) {
    const s = await getSource(id);
    if (!s) return back(path, '게시판을 찾을 수 없어요', false);
    if (!admin) {
      if (s.shared || !(await ownsSource(await myId(), id))) return back(path, '내가 연결한 게시판만 바로 가져올 수 있어요', false);
      const wait = minutesLeft(s.lastRunAt);
      if (wait > 0) return back(path, `${eunNeun(s.name)} 방금 확인했어요. ${wait}분 뒤에 다시 가져올 수 있어요.`, false);
    }
    const r = await collectSource(s);
    changed();
    back(path, `${s.name}: ${r.status}`, r.ok);
  }
  await guard();
  const all = await collectAll({ budgetMs: 45_000 });
  changed();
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
      seriesKey: keyFor(title, null),
      postedAt,
      applyStart: d('applyStart'),
      applyEnd: d('applyEnd'),
      organizer: str(form, 'organizer') || null,
      followUp: isFollowUp(title),
      manual: true,
    },
  ]);
  changed();
  back('/sources', '공고를 등록했어요');
}

export async function removeManual(form: FormData) {
  await guard();
  await deletePosting(Number(str(form, 'id')));
  changed();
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
  changed();
  back('/policy', `${host}을(를) 수집에서 제외하고 모은 공고 ${removed}건을 지웠어요`);
}
export async function includeSite(form: FormData) {
  await guard();
  await unblockHost(str(form, 'host'));
  changed();
  back('/policy', '수집 제외를 풀었어요');
}

/** Hides one recurring notice: for this person, or for everyone when the admin does it. */
export async function hidePosting(form: FormData) {
  const key = str(form, 'key');
  const back = safeBack(str(form, 'back'));
  if (!key) return redirect(back);
  if (await isAdmin()) {
    await setMark(EVERYONE, key, 'hide');
    changed();
    return withFlash(back, '모두에게 숨겼어요. 숨긴 공고 화면에서 되돌릴 수 있어요.');
  }
  await setMark(await ensureMyId(), key, 'hide');
  revalidatePath('/', 'layout');
  withFlash(back, '숨겼어요. 숨긴 공고 화면에서 되돌릴 수 있어요.');
}
export async function showPosting(form: FormData) {
  const key = str(form, 'key');
  const back = safeBack(str(form, 'back'), '/hidden');
  if (!key) return redirect(back);
  if (await isAdmin()) {
    await setMark(EVERYONE, key, 'show');
    changed();
  } else {
    await setMark(await ensureMyId(), key, 'show');
    revalidatePath('/', 'layout');
  }
  withFlash(back, '다시 보이게 했어요');
}
/** Muted words: titles containing one are hidden. The admin's apply to everyone. */
export async function addMutedWord(form: FormData) {
  const word = str(form, 'word').replace(/\s+/g, ' ');
  if (word.length < 2 || word.length > 20) return back('/hidden', '숨길 단어는 2~20자로 적어 주세요', false);
  if (await isAdmin()) {
    await muteWord(EVERYONE, word);
    changed();
  } else {
    await muteWord(await ensureMyId(), word);
    revalidatePath('/', 'layout');
  }
  back('/hidden', `제목에 '${word}' 단어가 있는 공고를 숨겨요`);
}
export async function removeMutedWord(form: FormData) {
  const word = str(form, 'word');
  if (await isAdmin()) {
    await unmuteWord(EVERYONE, word);
    changed();
  } else {
    const me = await myId();
    if (me) await unmuteWord(me, word);
    revalidatePath('/', 'layout');
  }
  back('/hidden', `'${word}' 단어 숨기기를 풀었어요`);
}

/** A saved notice is found again by its series, so a forecast turns into the real notice. */
const savedTarget = (form: FormData) => ({ seriesKey: str(form, 'key'), schoolId: str(form, 'school') || null });
const SAVED_MAX = 200;

/** Saves a notice to "관심 공고", or takes it off when it is already saved. */
export async function toggleSaved(form: FormData) {
  const t = savedTarget(form);
  const back = safeBack(str(form, 'back'));
  if (!t.seriesKey) return redirect(back);
  const me = await ensureMyId();
  if (str(form, 'on') === '1') {
    await unsave(me, t.seriesKey, t.schoolId);
    revalidatePath('/', 'layout');
    return withFlash(back, '관심 공고에서 뺐어요');
  }
  if ((await countSaved(me)) >= SAVED_MAX) return withFlash(back, `관심 공고는 ${SAVED_MAX}개까지 저장할 수 있어요`, false);
  const url = str(form, 'url');
  await save(me, { ...t, title: str(form, 'title').slice(0, 200) || t.seriesKey, url: /^https?:\/\//.test(url) ? url : '' });
  revalidatePath('/', 'layout');
  withFlash(back, '관심 공고에 저장했어요. 이 브라우저에만 저장돼요.');
}

/** Progress, memo and a personal deadline for a saved notice. */
export async function editSaved(form: FormData) {
  const t = savedTarget(form);
  const me = await myId();
  const status = str(form, 'status');
  const due = str(form, 'due');
  if (!me || !t.seriesKey) return back('/saved', '저장한 공고를 찾지 못했어요', false);
  if (!isSavedStatus(status)) return back('/saved', '진행 상황을 골라 주세요', false);
  if (due && !validIso(due)) return back('/saved', '날짜를 다시 골라 주세요', false);
  await updateSaved(me, t.seriesKey, t.schoolId, { status, memo: str(form, 'memo').slice(0, 1000), due: due || null });
  revalidatePath('/saved');
  back('/saved', '저장했어요');
}

/** Keywords someone wants to follow, such as 반도체 or 삼성전자. */
export async function followWord(form: FormData) {
  const word = str(form, 'word').replace(/\s+/g, ' ');
  const back = safeBack(str(form, 'back'));
  if (word.length < 2 || word.length > 20) return withFlash(back, '관심 키워드는 2~20자로 적어 주세요', false);
  const me = await ensureMyId();
  if ((await interestsFor(me)).length >= 20) return withFlash(back, '관심 키워드는 20개까지 등록할 수 있어요', false);
  await addInterest(me, word);
  revalidatePath('/', 'layout');
  withFlash(back, `'${word}' 키워드가 들어간 공고를 첫 화면에 모아 보여 드려요`);
}
export async function unfollowWord(form: FormData) {
  const word = str(form, 'word');
  const back = safeBack(str(form, 'back'));
  const me = await myId();
  if (me) await removeInterest(me, word);
  revalidatePath('/', 'layout');
  withFlash(back, `'${word}' 키워드를 뺐어요`);
}
