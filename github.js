// Publishes with GitHub itself, one commit at a time, so every publish can be
// taken back. The token goes to api.github.com and nowhere else.
class GitHub {
  constructor(repo, token, branch = 'main') { Object.assign(this, { repo, token, branch }); }

  async call(path, body, method = body ? 'POST' : 'GET', accept = 'application/vnd.github+json') {
    let r;
    try {
      r = await fetch(`https://api.github.com/repos/${this.repo}${path}`, {
        method, cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { Accept: accept, Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
        body: body && JSON.stringify(body),
      });
    } catch { throw new Error('مفيش اتصال بالإنترنت، جرّب تاني'); }
    if (!r.ok) {
      const e = new Error({
        401: 'المفتاح غلط أو انتهى',
        403: 'المفتاح مش مسموح له بالخطوة دي (محتاج Contents: Read and write)',
        404: 'المستودع مش موجود، أو المفتاح مش شايفه',
        409: 'فيه تغيير حصل في نفس اللحظة، جرّب تاني',
        422: 'فيه نسخة أحدث اتنشرت دلوقتي، جرّب تاني',
      }[r.status] || `GitHub رد بخطأ ${r.status}`);
      e.status = r.status;
      throw e;
    }
    return accept.includes('raw') ? r.text() : r.json();
  }

  async check() {
    const r = await this.call('');
    if (r.permissions && !r.permissions.push) throw new Error('المفتاح ده للقراءة بس');
  }

  async read(ref = this.branch) {
    return JSON.parse(await this.call(`/contents/content.json?ref=${encodeURIComponent(ref)}`, null, 'GET', 'application/vnd.github.raw+json'));
  }

  history() { return this.call(`/commits?path=content.json&sha=${encodeURIComponent(this.branch)}&per_page=15`); }

  // A file that is neither here nor already published would leave a hole.
  async has(path) {
    try { await this.call(`/contents/${path}?ref=${encodeURIComponent(this.branch)}`); } catch (e) {
      throw e.status === 404 ? new Error('فيه صورة أو صوت ضاع من المسودة. ضيفه تاني وبعدين انشر.') : e;
    }
  }

  // files: Map of "<sha256>.<ext>" to Blob.
  async publish(json, files, message, step) {
    const head = (await this.call(`/git/ref/heads/${this.branch}`)).object.sha;
    const live = await this.read(head);
    if (live.version !== json.basedOn) {
      const e = new Error('فيه نسخة اتنشرت من جهاز تاني بعد ما بدأت');
      e.newer = live;
      throw e;
    }
    const { basedOn, ...content } = json;
    const base = (await this.call(`/git/commits/${head}`)).tree.sha;
    const tree = [];
    let done = 0;
    for (const [name, blob] of files) {
      step(++done, files.size);
      const { sha } = await this.call('/git/blobs', { content: await toBase64(blob), encoding: 'base64' });
      tree.push({ path: `files/${name}`, mode: '100644', type: 'blob', sha });
    }
    tree.push({ path: 'content.json', mode: '100644', type: 'blob', content: JSON.stringify(content, null, 1) + '\n' });
    const made = await this.call('/git/trees', { base_tree: base, tree });
    const commit = await this.call('/git/commits', { message, tree: made.sha, parents: [head] });
    // Refused when somebody published in between.
    await this.call(`/git/refs/heads/${this.branch}`, { sha: commit.sha, force: false }, 'PATCH');
    return content;
  }
}

const toBase64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1] || '');
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
