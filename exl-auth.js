/* Ex Libris on GitHub Pages: sign-in and saving through Firebase.
   Inside Claude the pages save through `claude.use("db")` and `claude.use("user")`.
   Here the same two calls are answered by Firebase (Google sign-in + Firestore),
   so the rest of the site does not need to know which one it is running on.
   Each person's records live at data/users/<their id>/..., readable only by them
   (see the Firestore rules in the setup notes). */

/* Paste the values from Firebase console > Project settings > Your apps > SDK setup (Config). */
window.EXL_FIREBASE = {
  apiKey: "AIzaSyDyyNmoWyasDGgyl9AKAARSlM4aDfsTpX0",
  authDomain: "ex-libris-4bd42.firebaseapp.com",
  projectId: "ex-libris-4bd42",
  storageBucket: "ex-libris-4bd42.firebasestorage.app",
  messagingSenderId: "297083085226",
  appId: "1:297083085226:web:83dd45b2d8ba06b68ccbd3"
};

/* colour pairings: each person's book, and their own pages when signed in. Text stays ivory; walls and the one accent change. */
window.EXL_THEMES = {
  burgundy: { name: "Black & Burgundy", bg: "#151515", bg2: "#222222", accent: "#8f2b2b", hi: "#c9655c", rgb: "201,101,92",  ribbon: "#76201f" },
  gold:     { name: "Ink & Gold",       bg: "#131211", bg2: "#211f1b", accent: "#8a6a2f", hi: "#cfab63", rgb: "207,171,99",  ribbon: "#7a5a22" },
  navy:     { name: "Midnight & Silver",bg: "#0f131a", bg2: "#1a2130", accent: "#4a6488", hi: "#a9bdd6", rgb: "169,189,214", ribbon: "#2f4a6e" },
  forest:   { name: "Forest & Moss",    bg: "#111511", bg2: "#1b221c", accent: "#5b733a", hi: "#a9bf7f", rgb: "169,191,127", ribbon: "#41592a" },
  plum:     { name: "Plum & Rose",      bg: "#161115", bg2: "#241a23", accent: "#7a3b62", hi: "#d095b8", rgb: "208,149,184", ribbon: "#5e2a4b" },
  ochre:    { name: "Slate & Ochre",    bg: "#151617", bg2: "#222427", accent: "#94642a", hi: "#d8a05a", rgb: "216,160,90",  ribbon: "#7c501d" }
};
window.exlTheme = function (key, el) {
  const t = window.EXL_THEMES[key] || window.EXL_THEMES.burgundy, st = (el || document.documentElement).style;
  st.setProperty("--bg", t.bg); st.setProperty("--bg-2", t.bg2); st.setProperty("--accent", t.accent);
  st.setProperty("--accent-hi", t.hi); st.setProperty("--ahr", t.rgb); st.setProperty("--ribbon", t.ribbon);
  return t;
};
(function () { try { const r = JSON.parse(localStorage.getItem("exl_share_v1") || "null"); if (r && r.v && r.v.theme) window.exlTheme(r.v.theme); } catch (e) {} })();

(function () {
  const cfg = window.EXL_FIREBASE;
  const on = !!(cfg && cfg.apiKey && cfg.projectId);
  const LOCAL = /^(planner_v2_|planner_sync_meta$|almanac_v1$|chapters_v1$|exl_)/;
  const V = "10.14.1", B = "https://www.gstatic.com/firebasejs/" + V + "/";

  const ready = !on ? Promise.resolve(null) : (async () => {
    const [app, auth, fs] = await Promise.all([
      import(B + "firebase-app.js"), import(B + "firebase-auth.js"), import(B + "firebase-firestore.js")]);
    const a = app.initializeApp(cfg), au = auth.getAuth(a), db = fs.getFirestore(a);
    try { await auth.getRedirectResult(au); } catch (e) { console.warn(e); }
    const user = await new Promise(r => { const off = auth.onAuthStateChanged(au, u => { off(); r(u); }); });
    return { auth, au, fs, db, user };
  })().catch(e => { console.warn("Ex Libris: could not reach Firebase", e); return null; });

  /* the small slice of the Claude db shape the pages use: collection(path).doc(id).set/get/delete, collection.onSnapshot */
  const collection = (F, path) => {
    const c = F.fs.collection(F.db, path);
    return {
      doc: id => { const d = F.fs.doc(c, id); return { set: v => F.fs.setDoc(d, v), get: () => F.fs.getDoc(d), delete: () => F.fs.deleteDoc(d) }; },
      onSnapshot: (next, err) => F.fs.onSnapshot(c, { includeMetadataChanges: true }, next,
        e => { if (err) err({ code: String(e && e.code || "error").replace(/-/g, "_"), message: e && e.message }); })
    };
  };

  window.claude = {
    use: async name => {
      const F = await ready;
      if (!F || !F.user) return null;
      if (name === "db") return { collection: p => collection(F, p) };
      if (name === "user") return { id: async () => F.user.uid, name: async () => F.user.displayName || "" };
      return null; /* artifact, assets, downloads: Claude-only */
    }
  };

  /* sign in / out. Signing out clears this browser's copy, so the next person on the same computer starts clean. */
  window.exlAccount = {
    enabled: on,
    ready,
    signIn: async () => {
      const F = await ready; if (!F) return;
      const p = new F.auth.GoogleAuthProvider();
      try { await F.auth.signInWithPopup(F.au, p); location.reload(); }
      catch (e) {
        if (e && /popup-blocked|operation-not-supported/.test(e.code)) await F.auth.signInWithRedirect(F.au, p);
        else if (!(e && /popup-closed|cancelled-popup/.test(e.code))) alert("Could not sign in. " + (e && e.message || ""));
      }
    },
    signOut: async () => {
      const F = await ready; if (!F) return;
      await F.auth.signOut(F.au);
      try { Object.keys(localStorage).filter(k => LOCAL.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {}
      location.reload();
    }
  };

  /* the account control in the menu bar, and the owner's name on the cover */
  const paint = async () => {
    const el = document.getElementById("acct"); if (!el || !on) return;
    const F = await ready; el.hidden = !F;
    if (!F) return;
    if (F.user) {
      const nm = F.user.displayName || (F.user.email || "").split("@")[0];
      el.textContent = "Sign out"; el.title = "Signed in as " + (F.user.email || nm);
      el.onclick = () => window.exlAccount.signOut();
      let own = ""; try { const r = JSON.parse(localStorage.getItem("exl_share_v1") || "null"); own = (r && r.v && r.v.name || "").trim(); } catch (e) {}
      const o = document.querySelector("#cover .owner") || document.querySelector(".owner"); if (o && (own || nm)) o.textContent = own || nm;
    } else {
      el.textContent = "Sign in"; el.title = "Sign in with Google to keep your records on every device";
      el.onclick = () => window.exlAccount.signIn();
      /* no one is signed in: the cover is nobody's yet, so it invites rather than naming the site's maker */
      const o = document.querySelector("#cover .owner");
      if (o) { const b = document.createElement("button"); b.type = "button"; b.className = "owner-in"; b.textContent = "Sign in to begin your book"; b.onclick = () => window.exlAccount.signIn(); o.replaceChildren(b); }
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paint); else paint();
})();
