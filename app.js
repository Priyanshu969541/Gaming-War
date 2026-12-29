// ==========================================
// 1. FIREBASE & RAZORPAY CONFIGURATION
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyDmUU5RDEdIiL34Bnqa_tfxKnFb_7OT1Kc",
  authDomain: "priyanshu-638ae.firebaseapp.com",
  projectId: "priyanshu-638ae",
  storageBucket: "priyanshu-638ae.firebasestorage.app",
  messagingSenderId: "810261602850",
  appId: "1:810261602850:web:b4fdb13a87e16f00f5607b",
  measurementId: "G-Q4B37Y6LL5"
};

const RAZORPAY_KEY_ID = "YOUR_RAZORPAY_KEY_ID";
const ADMIN_UPI_ID = "mrpriyanshu9836@nyes";

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

// Persistent Login: User ek baar login karega to logout karne tak login rahega
auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
  .catch((err) => console.error("Auth persistence error:", err));

let isSignupMode = false;
let currentUser = null;
let currentBalance = 0;
let selectedGame = "ALL";
let unsubscribeTournaments = null;
let joinedTournamentIds = new Set();
let currentHistoryTab = "upcoming";
let youtubeLiveUrl = "";
let currentDetailTournamentId = null;

// URL se Referral ID (?ref=USER_UID) pakdein
const urlParams = new URLSearchParams(window.location.search);
const referredByUid = urlParams.get("ref");
if (referredByUid) {
  localStorage.setItem("gw_referred_by", referredByUid);
}

// ==========================================
// 2. NAVIGATION, LOGIN / SIGNUP & PROFILE
// ==========================================
function showSection(sectionId) {
  document.querySelectorAll(".section").forEach((sec) => {
    sec.style.display = "none";
  });
  const target = document.getElementById(sectionId + "-section");
  if (target) target.style.display = "block";
}

function switchAuthTab(tab) {
  const loginBox = document.getElementById("login-form-box");
  const signupBox = document.getElementById("signup-form-box");
  const loginTab = document.getElementById("auth-tab-login");
  const signupTab = document.getElementById("auth-tab-signup");

  if (loginBox) loginBox.style.display = tab === "login" ? "block" : "none";
  if (signupBox) signupBox.style.display = tab === "signup" ? "block" : "none";
  if (loginTab) {
    loginTab.style.background = tab === "login" ? "#7c3aed" : "#1e1b4b";
    loginTab.style.color = tab === "login" ? "#fff" : "#94a3b8";
  }
  if (signupTab) {
    signupTab.style.background = tab === "signup" ? "#7c3aed" : "#1e1b4b";
    signupTab.style.color = tab === "signup" ? "#fff" : "#94a3b8";
  }
}

function loginUser() {
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  if (!email || !password) {
    return alert("Email aur password dono daalein!");
  }

  auth.signInWithEmailAndPassword(email, password)
    .then(() => {
      localStorage.setItem("gw_logged_in", "1");
    })
    .catch((err) => alert("Login Error: " + err.message));
}
function forgotPassword() {
  const emailInput = document.getElementById("login-email");
  let email = emailInput ? emailInput.value.trim() : "";

  if (!email) {
    email = prompt("Apna registered Gmail address daalein:");
    if (!email) return;
    email = email.trim();
  }

  auth.sendPasswordResetEmail(email)
    .then(() => {
      alert("Password reset link aapke Gmail par bhej diya gaya hai! (Inbox aur Spam folder check karein)");
    })
    .catch((err) => {
      alert("Error: " + err.message);
    });
}

function signupUser() {
  const firstName = document.getElementById("signup-first-name").value.trim();
  const lastNameEl = document.getElementById("signup-last-name");
  const lastName = lastNameEl ? lastNameEl.value.trim() : "";
  const username = document.getElementById("signup-username").value.trim();
  const email = document.getElementById("signup-email").value.trim();
  const mobile = document.getElementById("signup-mobile").value.trim();
  const dob = document.getElementById("signup-dob").value;
  const genderEl = document.querySelector('input[name="signup-gender"]:checked');
  const gender = genderEl ? genderEl.value : "Male";
  const password = document.getElementById("signup-password").value;

  if (!firstName || !username || !email || !mobile || !/^\d{10}$/.test(mobile) || !password) {
    return alert("Please saari required details aur 10-digit mobile number sahi se bharein.");
  }

  const refUid = localStorage.getItem("gw_referred_by") || null;

  auth.createUserWithEmailAndPassword(email, password)
    .then((cred) => {
      const newUserUid = cred.user.uid;
      const welcomeBonus = refUid ? 10 : 0;
      localStorage.setItem("gw_logged_in", "1");

      return db.collection("users").doc(newUserUid).set({
        firstName: firstName,
        lastName: lastName,
        name: (firstName + " " + lastName).trim(),
        username: username,
        email: email,
        mobile: mobile,
        dob: dob,
        gender: gender,
        photoURL: "",
        balance: welcomeBonus,
        winningBalance: 0,
        totalWinnings: 0,
        totalPayouts: 0,
        referredBy: refUid,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      }).then(() => {
        if (refUid && refUid !== newUserUid) {
          db.collection("users").doc(refUid).update({
            balance: firebase.firestore.FieldValue.increment(20)
          }).catch(() => {});

          db.collection("transactions").add({
            userId: refUid,
            type: "credit",
            amount: 20,
            note: "Referral Bonus (" + username + " joined)",
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          }).catch(() => {});

          if (welcomeBonus > 0) {
            db.collection("transactions").add({
              userId: newUserUid,
              type: "credit",
              amount: welcomeBonus,
              note: "Welcome Referral Bonus",
              createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }).catch(() => {});
          }
          localStorage.removeItem("gw_referred_by");
        }
      });
    })
    .then(() => {
      alert("Account successfully ban gaya!");
    })
    .catch((err) => alert("Signup Error: " + err.message));
}

function loadUserProfile(uid) {
  db.collection("users").doc(uid).onSnapshot((doc) => {
    if (!doc.exists) return;
    const u = doc.data();

    currentBalance = Number(u.balance || 0);
    const winBal = Number(u.winningBalance || 0);
    const totalWinnings = Number(u.totalWinnings || 0);
    const totalPayouts = Number(u.totalPayouts || 0);
    const deposited = Math.max(0, currentBalance - winBal);

    const displayName = u.username || u.firstName || u.name || "Player";

    const homeNameEl = document.getElementById("home-user-name");
    const drawerNameEl = document.getElementById("drawer-name");
    const drawerUidEl = document.getElementById("drawer-uid");
    const headerBalEl = document.getElementById("header-balance");
    const gtHeaderBalEl = document.getElementById("gt-header-balance");
    const walletBalEl = document.getElementById("wallet-balance");
    const walletDepEl = document.getElementById("wallet-deposited");
    const walletWinEl = document.getElementById("wallet-winning");
    const walletEarnEl = document.getElementById("wallet-earnings");
    const walletPayEl = document.getElementById("wallet-payouts");

    if (homeNameEl) homeNameEl.innerText = displayName;
    if (drawerNameEl) drawerNameEl.innerText = displayName;
    if (drawerUidEl) drawerUidEl.innerText = uid.slice(0, 6).toUpperCase();
    if (headerBalEl) headerBalEl.innerText = currentBalance.toFixed(1);
    if (gtHeaderBalEl) gtHeaderBalEl.innerText = currentBalance.toFixed(1);
    if (walletBalEl) walletBalEl.innerText = currentBalance.toFixed(1);
    if (walletDepEl) walletDepEl.innerText = deposited.toFixed(1);
    if (walletWinEl) walletWinEl.innerText = winBal.toFixed(1);
    if (walletEarnEl) walletEarnEl.innerText = totalWinnings;
    if (walletPayEl) walletPayEl.innerText = totalPayouts;

    // Profile Edit Fields Populate karein
    const pFirst = document.getElementById("prof-first-name");
    const pLast = document.getElementById("prof-last-name");
    const pUser = document.getElementById("prof-username");
    const pEmail = document.getElementById("prof-email");
    const pMobile = document.getElementById("prof-mobile");
    const pDob = document.getElementById("prof-dob");
    const pAvatar = document.getElementById("profile-avatar-img");

    if (pFirst) pFirst.value = u.firstName || "";
    if (pLast) pLast.value = u.lastName || "";
    if (pUser) pUser.value = u.username || "";
    if (pEmail) pEmail.value = u.email || (currentUser ? currentUser.email : "");
    if (pMobile) pMobile.value = u.mobile || "";
    if (pDob) pDob.value = u.dob || "";
    if (pAvatar && u.photoURL) pAvatar.src = u.photoURL;

    if (u.gender) {
      const gRadio = document.querySelector(`input[name="prof-gender"][value="${u.gender}"]`);
      if (gRadio) gRadio.checked = true;
    }
  });
}

function handleProfilePhotoUpload(event) {
  const file = event.target.files[0];
  if (!file || !currentUser) return;
  const statusEl = document.getElementById("photo-upload-status");
  if (statusEl) statusEl.innerText = "Photo save ho rahi hai...";

  const reader = new FileReader();
  reader.onload = function (e) {
    const base64Img = e.target.result;
    const imgEl = document.getElementById("profile-avatar-img");
    if (imgEl) imgEl.src = base64Img;

    db.collection("users").doc(currentUser.uid).update({
      photoURL: base64Img
    }).then(() => {
      if (statusEl) statusEl.innerText = "Profile photo update ho gayi ✔";
    }).catch((err) => {
      if (statusEl) statusEl.innerText = "Error: " + err.message;
    });
  };
  reader.readAsDataURL(file);
}

function updateUserProfile() {
  if (!currentUser) return;
  const genderEl = document.querySelector('input[name="prof-gender"]:checked');
  const mobile = document.getElementById("prof-mobile").value.trim();
  if (mobile && !/^\d{10}$/.test(mobile)) return alert("Mobile number 10 digit ka hona chahiye.");

  const firstName = document.getElementById("prof-first-name").value.trim();
  const lastName = document.getElementById("prof-last-name").value.trim();
  const username = document.getElementById("prof-username").value.trim();

  db.collection("users").doc(currentUser.uid).update({
    firstName: firstName,
    lastName: lastName,
    name: (firstName + " " + lastName).trim(),
    username: username,
    mobile: mobile,
    dob: document.getElementById("prof-dob").value,
    gender: genderEl ? genderEl.value : "Male"
  }).then(() => {
    alert("Profile updated ✔");
  }).catch((err) => alert(err.message));
}

function changeUserPassword() {
  const oldPass = document.getElementById("prof-old-password").value;
  const newPass = document.getElementById("prof-new-password").value;
  if (!oldPass || !newPass || newPass.length < 6) {
    return alert("Old password aur kam se kam 6 character ka New password daalein.");
  }
  const user = auth.currentUser;
  const cred = firebase.auth.EmailAuthProvider.credential(user.email, oldPass);

  user.reauthenticateWithCredential(cred)
    .then(() => user.updatePassword(newPass))
    .then(() => {
      alert("Password successfully change ho gaya!");
      document.getElementById("prof-old-password").value = "";
      document.getElementById("prof-new-password").value = "";
    })
    .catch((err) => alert("Error: " + err.message));
}

function logoutUser() {
  localStorage.removeItem("gw_logged_in");
  auth.signOut();
}

// ==========================================
// 3. AUTH STATE & BRANDING / GAMES / BANNERS
// ==========================================
auth.onAuthStateChanged((user) => {
  const authSection = document.getElementById("auth-section");
  const bottomNav = document.getElementById("bottom-nav");

  loadAppBranding();
  loadBannerSlider();
  loadDynamicGames();

  if (user) {
    currentUser = user;
    localStorage.setItem("gw_logged_in", "1");
    if (authSection) authSection.style.display = "none";
    if (bottomNav) bottomNav.style.display = "flex";
    showSection("home");
    loadUserProfile(user.uid);
    loadTournaments();
    loadTransactions(user.uid);
  } else {
    currentUser = null;
    if (localStorage.getItem("gw_logged_in") === "1") {
      // APK WebView loading ke dauran 1.5 sec wait karein
      setTimeout(() => {
        if (!auth.currentUser && authSection) {
          authSection.style.display = "block";
          if (bottomNav) bottomNav.style.display = "none";
          document.querySelectorAll(".section").forEach((s) => {
            if (s.id !== "auth-section") s.style.display = "none";
          });
        }
      }, 1500);
    } else {
      if (authSection) authSection.style.display = "block";
      if (bottomNav) bottomNav.style.display = "none";
      document.querySelectorAll(".section").forEach((s) => {
        if (s.id !== "auth-section") s.style.display = "none";
      });
    }
  }
});

function loadAppBranding() {
  db.collection("settings").doc("app_config").onSnapshot((doc) => {
    if (!doc.exists) return;
    const data = doc.data();

    if (data.youtubeLiveUrl) {
      youtubeLiveUrl = data.youtubeLiveUrl;
    }

    if (data.loginBgUrl) {
      const authSec = document.getElementById("auth-section");
      if (authSec) {
        authSec.style.backgroundImage =
          "linear-gradient(rgba(9, 6, 18, 0.65), rgba(9, 6, 18, 0.88)), url('" +
          data.loginBgUrl + "')";
      }
    }

    const logoEl = document.getElementById("app-logo");
    const defaultCrown = document.getElementById("default-crown");
    if (logoEl && data.logoUrl) {
      logoEl.src = data.logoUrl;
      logoEl.style.display = "block";
      if (defaultCrown) defaultCrown.style.display = "none";
    }

    const tileMap = [
      { key: "bgmiCardUrl", selector: ".bgmi-tile" },
      { key: "ffCardUrl", selector: ".ff-tile" },
      { key: "mcCardUrl", selector: ".mc-tile" },
      { key: "cocCardUrl", selector: ".coc-tile" }
    ];
    tileMap.forEach((item) => {
      const tile = document.querySelector(item.selector);
      if (tile && data[item.key]) {
        tile.style.backgroundImage = "url('" + data[item.key] + "')";
        tile.style.backgroundSize = "cover";
        tile.style.backgroundPosition = "center";
      }
    });
  }, () => {});
}

function loadDynamicGames() {
  const grid = document.querySelector(".games-grid");
  if (!grid) return;

  db.collection("games").orderBy("createdAt", "asc").onSnapshot((snapshot) => {
    grid.querySelectorAll(".dynamic-game-tile").forEach((el) => el.remove());

    snapshot.forEach((doc) => {
      const g = doc.data();
      const safeName = (g.name || "Game").replace(/'/g, "\\'");
      const tile = document.createElement("div");
      tile.className = "game-tile dynamic-game-tile";
      tile.setAttribute("onclick", "filterByGame('" + safeName + "')");
      if (g.imageUrl) {
        tile.style.backgroundImage = "url('" + g.imageUrl + "')";
        tile.style.backgroundSize = "cover";
        tile.style.backgroundPosition = "center";
      } else {
        tile.style.background = "linear-gradient(135deg, #581c87, #be185d)";
      }
      tile.innerHTML = '<div class="tile-overlay">' + g.name + '</div>';
      grid.appendChild(tile);
    });
  }, () => {});
}

function toggleWalletPanel(panelId) {
  ["add-coins-panel", "withdraw-panel", "tx-panel"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const isOpening = el.style.display !== "block";
    el.style.display = id === panelId ? (isOpening ? "block" : "none") : "none";
    if (id === panelId && isOpening) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

// ==========================================
// 4. TOURNAMENTS (JOIN + WATCH BUTTON)
// ==========================================
let currentGameTab = "upcoming";

function filterByGame(gameName) {
  selectedGame = gameName;
  const titleEl = document.getElementById("gt-page-title");
  if (titleEl) {
    titleEl.innerText = gameName === "ALL" ? "All Tournaments" : gameName;
  }
  const balEl = document.getElementById("gt-header-balance");
  if (balEl) balEl.innerText = Number(currentBalance || 0).toFixed(1);

  showSection("game-tournaments");
  switchGameTab("upcoming");
}

function switchGameTab(tab) {
  currentGameTab = tab;
  ["ongoing", "upcoming", "results"].forEach((t) => {
    const btn = document.getElementById("gt-tab-" + t);
    if (!btn) return;
    if (t === tab) {
      btn.style.color = "#fff";
      btn.style.borderBottom = "3px solid #a855f7";
    } else {
      btn.style.color = "#94a3b8";
      btn.style.borderBottom = "3px solid transparent";
    }
  });
  loadGamePageMatches();
}

function loadGamePageMatches() {
  const listEl = document.getElementById("gt-matches-list");
  if (!listEl || !currentUser) return;
  listEl.innerHTML = '<p class="muted" style="text-align:center;">Loading matches...</p>';

  db.collection("registrations")
    .where("userId", "==", currentUser.uid)
    .get()
    .then((regSnap) => {
      joinedTournamentIds.clear();
      regSnap.forEach((doc) => {
        const d = doc.data();
        if (d.tournamentId) joinedTournamentIds.add(d.tournamentId);
      });

      db.collection("tournaments")
        .orderBy("createdAt", "desc")
        .get()
        .then((snapshot) => {
          let html = "";
          let count = 0;

          snapshot.forEach((doc) => {
            const t = doc.data();

            if (selectedGame !== "ALL") {
              const sel = selectedGame.toString().toLowerCase().trim();
              const tGame = (t.game || "").toString().toLowerCase().trim();
              const tType = (t.type || "").toString().toLowerCase().trim();
              const tTitle = (t.title || "").toString().toLowerCase().trim();

              if (sel.includes("tdm")) {
                if (tType !== "tdm" && !tTitle.includes("tdm")) return;
              } else {
                if (tGame !== sel && !tTitle.includes(sel)) return;
              }
            }

            const status = (t.status || "upcoming").toString().toLowerCase().trim();
            if (currentGameTab === "upcoming" && status !== "upcoming") return;
            if (currentGameTab === "ongoing" && status !== "ongoing") return;
            if (currentGameTab === "results" && status !== "ended") return;

            count++;
            const fee = (t.fee !== undefined ? t.fee : t.entryFee) ?? 0;
            const prize = (t.prize !== undefined ? t.prize : t.prizePool) ?? 0;
            const perKill = t.perKill ?? 0;
            const joinedCount = Number(t.joinedCount || 0);
            const maxSlots = Number(t.maxSlots || t.totalSlots || t.slots || (t.teamSize ? t.teamSize * 2 : 48));
            const percent = Math.min(100, Math.round((joinedCount / maxSlots) * 100));
            const matchTime = t.time || t.dateTime || "Soon";
            const safeTitle = (t.title || "Tournament").replace(/'/g, "\\'");
            const isJoined = joinedTournamentIds.has(doc.id);
            const isFull = joinedCount >= maxSlots;
            const formatBadge = t.format || t.type || "Solo";
            const bannerImg = t.bannerUrl || t.imageUrl || "";
            const watchUrl = (t.watchUrl || "").trim();

            let actionBtn = "";
            if (status === "ended") {
              actionBtn = `<button onclick="event.stopPropagation(); showMatchResult('${doc.id}')" style="background:#4c1d95; color:#fff; border:none; padding:10px 14px; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">RESULT 🏆</button>`;
            } else if (isJoined) {
              actionBtn = `<button onclick="event.stopPropagation(); viewTournamentDetails('${doc.id}')" style="background:#16a34a; color:#fff; border:none; padding:10px 14px; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">VIEW 👁️</button>`;
            } else if (isFull) {
              actionBtn = `<button disabled style="background:#000; color:#fbbf24; border:1px solid #444; padding:10px 12px; border-radius:8px; font-weight:bold; font-size:11px;">FULL</button>`;
            } else {
              actionBtn = `<button onclick="event.stopPropagation(); joinTournament('${doc.id}', '${safeTitle}', ${fee})" style="background:#10b981; color:#fff; border:none; padding:10px 14px; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">${fee > 0 ? "₹" + fee + " JOIN" : "FREE JOIN"}</button>`;
            }

            const watchBtn = watchUrl
              ? `<button onclick="event.stopPropagation(); window.open('${watchUrl}', '_blank')" style="background:#dc2626; color:#fff; border:none; padding:10px 12px; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">WATCH ▶</button>`
              : `<button onclick="event.stopPropagation(); alert('Is match ka live link abhi nahi dala gaya hai.')" style="background:#334155; color:#94a3b8; border:none; padding:10px 12px; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">WATCH ▶</button>`;

            html += `
              <div onclick="openMatchDetail('${doc.id}')" style="background:#140e24; border:1px solid #3b2d6b; border-radius:14px; overflow:hidden; box-shadow:0 4px 12px rgba(0,0,0,0.4); cursor:pointer;">
                ${bannerImg ? `<img src="${bannerImg}" style="width:100%; height:150px; object-fit:cover; display:block;" />` : `<div style="width:100%; height:90px; background:linear-gradient(135deg,#4c1d95,#be185d); display:flex; align-items:center; justify-content:center; font-size:28px;">🏆</div>`}

                <div style="padding:12px;">
                  <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
                    <span style="background:#f87171; color:#fff; font-size:11px; font-weight:bold; padding:3px 10px; border-radius:6px;">${formatBadge}</span>
                    <span style="background:#10b981; color:#fff; font-size:11px; font-weight:600; padding:3px 10px; border-radius:6px; flex:1; text-align:center;">Fast Withdrawal</span>
                  </div>

                  <h4 style="margin:0 0 10px; color:#fff; font-size:15px;">${t.title || "Tournament"}</h4>

                  <div style="display:grid; grid-template-columns:1fr 1fr 1fr; border-top:1px solid #2e1a5e; border-bottom:1px solid #2e1a5e; padding:10px 0; text-align:center; margin-bottom:12px;">
                    <div>
                      <div style="font-size:11px; color:#f87171; font-weight:bold;">TIME</div>
                      <div style="font-size:12px; color:#e2e8f0; margin-top:2px;">${matchTime}</div>
                    </div>
                    <div style="border-left:1px solid #2e1a5e; border-right:1px solid #2e1a5e;">
                      <div style="font-size:11px; color:#34d399; font-weight:bold;">PRIZE POOL</div>
                      <div style="font-size:14px; color:#34d399; font-weight:bold; margin-top:2px;">₹${prize}</div>
                    </div>
                    <div>
                      <div style="font-size:11px; color:#38bdf8; font-weight:bold;">PER KILL</div>
                      <div style="font-size:14px; color:#38bdf8; font-weight:bold; margin-top:2px;">₹${perKill}</div>
                    </div>
                  </div>

                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <div style="flex:1;">
                      <div style="font-size:12px; color:#cbd5e1; margin-bottom:4px; font-weight:bold;">${joinedCount}/${maxSlots}</div>
                      <div style="width:100%; height:6px; background:#2e1a5e; border-radius:999px; overflow:hidden;">
                        <div style="width:${percent}%; height:100%; background:#a855f7;"></div>
                      </div>
                    </div>
                    <div style="display:flex; gap:6px;">
                      ${actionBtn}
                      ${watchBtn}
                    </div>
                  </div>
                </div>
              </div>
            `;
          });

          listEl.innerHTML = count === 0
            ? `<p class="muted" style="text-align:center; padding:24px;">Is tab mein abhi koi ${selectedGame === "ALL" ? "" : selectedGame + " "}match nahi hai.</p>`
            : html;
        });
    });
}

function loadTournaments() {
  if (unsubscribeTournaments) unsubscribeTournaments();
  if (!currentUser) return;

  db.collection("registrations")
    .where("userId", "==", currentUser.uid)
    .onSnapshot((regSnapshot) => {
      joinedTournamentIds.clear();
      regSnapshot.forEach((doc) => {
        const data = doc.data();
        if (data.tournamentId) joinedTournamentIds.add(data.tournamentId);
      });

      unsubscribeTournaments = db.collection("tournaments")
        .orderBy("createdAt", "desc")
        .onSnapshot((snapshot) => {
          const list = document.getElementById("tournaments-list");
          if (!list) return;
          list.innerHTML = "";

          let count = 0;
          snapshot.forEach((doc) => {
            const t = doc.data();
            if ((t.status || "upcoming").toString().toLowerCase().trim() === "ended") return;

            if (selectedGame !== "ALL") {
              const sel = selectedGame.toString().toLowerCase().trim();
              const tGame = (t.game || "").toString().toLowerCase().trim();
              const tType = (t.type || "").toString().toLowerCase().trim();
              const tTitle = (t.title || "").toString().toLowerCase().trim();

              if (sel.includes("tdm")) {
                if (tType !== "tdm" && !tTitle.includes("tdm")) return;
              } else {
                if (tGame !== sel && !tTitle.includes(sel)) return;
              }
            }

            count++;
            const fee = (t.fee !== undefined ? t.fee : t.entryFee) ?? 0;
            const prize = (t.prize !== undefined ? t.prize : t.prizePool) ?? 0;
            const perKill = t.perKill ?? 0;
            const joinedCount = t.joinedCount || 0;
            const maxSlots = t.maxSlots || t.totalSlots || t.slots || (t.teamSize ? t.teamSize * 2 : 100);
            const matchTime = t.time || t.dateTime || "Soon";
            const safeTitle = (t.title || "Tournament").replace(/'/g, "\\'");
            const isJoined = joinedTournamentIds.has(doc.id);

            const btnLabel = fee > 0 ? ("₹" + fee + " JOIN") : "FREE JOIN";
            const actionButton = isJoined
              ? '<button class="btn-primary" style="width:auto; padding:8px 14px; font-size:0.8rem; background:#16a34a;" onclick="event.stopPropagation(); viewTournamentDetails(\'' + doc.id + '\')">View 👁️</button>'
              : '<button class="btn-primary" style="width:auto; padding:8px 14px; font-size:0.8rem;" onclick="event.stopPropagation(); joinTournament(\'' + doc.id + '\', \'' + safeTitle + '\', ' + fee + ')">' + btnLabel + '</button>';

            list.innerHTML +=
              '<div class="tournament-card" onclick="openMatchDetail(\'' + doc.id + '\')" style="cursor:pointer;">' +
                '<div>' +
                  '<h4>' + (t.title || "Tournament") + '</h4>' +
                  '<p class="muted">' + (t.game || "Game") + ' · Prize: ₹' + prize + ' · Kill: ₹' + perKill + '</p>' +
                  '<p class="muted">⏰ ' + matchTime + ' · 👥 <strong style="color:#c084fc;">' + joinedCount + '/' + maxSlots + ' Joined</strong></p>' +
                '</div>' +
                actionButton +
              '</div>';
          });

          if (count === 0) {
            list.innerHTML = '<p class="muted">' + (selectedGame === "ALL" ? "Abhi koi live tournament nahi hai." : selectedGame + " ka abhi koi match nahi hai.") + '</p>';
          }
        });
    });
}

// ==========================================
// 4B. MATCH DETAILS (DESCRIPTION & JOINED MEMBERS)
// ==========================================
function openMatchDetail(tournamentId) {
  currentDetailTournamentId = tournamentId;
  showSection("match-detail");
  switchDetailTab("desc");

  db.collection("tournaments").doc(tournamentId).get().then((doc) => {
    if (!doc.exists) return;
    const t = doc.data();
    const game = t.game || "";
    const fee = (t.fee !== undefined ? t.fee : t.entryFee) ?? 0;
    const prize = (t.prize !== undefined ? t.prize : t.prizePool) ?? 0;
    const perKill = t.perKill ?? 0;
    const safeTitle = (t.title || "Tournament").replace(/'/g, "\\'");

    document.getElementById("md-top-title").innerText = t.title || "Match Details";
    document.getElementById("md-title").innerText = t.title || "Tournament";
    document.getElementById("md-team").innerText = t.format || t.type || "Solo";
    document.getElementById("md-fee").innerText = fee;
    document.getElementById("md-type").innerText = fee > 0 ? "PAID" : "FREE";
    document.getElementById("md-map").innerText = t.map || (game.toLowerCase().includes("free fire") ? "Bermuda" : "Classic");
    document.getElementById("md-time").innerText = t.time || t.dateTime || "Soon";
    document.getElementById("md-prize").innerText = "₹" + prize;
    document.getElementById("md-kill").innerText = "₹" + perKill;

    const img = document.getElementById("md-banner-img");
    const fb = document.getElementById("md-banner-fallback");
    if (t.bannerUrl || t.imageUrl) {
      img.src = t.bannerUrl || t.imageUrl;
      img.style.display = "block";
      fb.style.display = "none";
    } else {
      img.style.display = "none";
      fb.style.display = "block";
    }

    let rules = [];
    if (game.toLowerCase().includes("free fire")) {
      rules = [
        "Room ID & Password match start hone se 15 min pehle App mein milega.",
        "Emulator, Hack ya Config file use karne par instant ban.",
        "Minimum ID Level 45 hona zaroori hai.",
        "Unregistered player invite karne par ID ban hogi."
      ];
    } else if ((t.type || "").toUpperCase() === "TDM") {
      rules = [
        "Grenade aur Slide strictly prohibited hai.",
        "Unregistered player invite karne par ID ban hogi.",
        "Minimum ID Level 45 hona zaroori hai.",
        "Room ID & Password match se 15 min pehle App mein milega."
      ];
    } else {
      rules = [
        "Room ID & Password match start hone se 15 min pehle App mein milega.",
        "Hack, Emulator ya Config file use karne par instant ban.",
        "Minimum ID Level 45 hona zaroori hai.",
        "Prize winning match khatam hone ke baad wallet mein credit hoga."
      ];
    }

    document.getElementById("md-rules-list").innerHTML = rules.map((r) => `<li>${r}</li>`).join("");

    const actionBtn = document.getElementById("md-action-btn");
    const status = (t.status || "upcoming").toString().toLowerCase().trim();
    if (status === "ended") {
      actionBtn.innerText = "VIEW MATCH RESULT 🏆";
      actionBtn.style.background = "#4c1d95";
      actionBtn.onclick = () => showMatchResult(tournamentId);
    } else if (joinedTournamentIds.has(tournamentId)) {
      actionBtn.innerText = "VIEW ROOM ID & PASS 👁️";
      actionBtn.style.background = "#16a34a";
      actionBtn.onclick = () => viewTournamentDetails(tournamentId);
    } else {
      actionBtn.innerText = fee > 0 ? `JOIN NOW (₹${fee})` : "JOIN NOW (FREE)";
      actionBtn.style.background = "#7c3aed";
      actionBtn.onclick = () => joinTournament(tournamentId, safeTitle, fee);
    }
  });
}

function switchDetailTab(tab) {
  const descPanel = document.getElementById("md-panel-desc");
  const playersPanel = document.getElementById("md-panel-players");
  const descTab = document.getElementById("md-tab-desc");
  const playersTab = document.getElementById("md-tab-players");

  if (tab === "desc") {
    descPanel.style.display = "block";
    playersPanel.style.display = "none";
    descTab.style.color = "#fff";
    descTab.style.borderBottom = "3px solid #10b981";
    playersTab.style.color = "#94a3b8";
    playersTab.style.borderBottom = "3px solid transparent";
  } else {
    descPanel.style.display = "none";
    playersPanel.style.display = "block";
    playersTab.style.color = "#fff";
    playersTab.style.borderBottom = "3px solid #10b981";
    descTab.style.color = "#94a3b8";
    descTab.style.borderBottom = "3px solid transparent";
    loadMatchJoinedMembers(currentDetailTournamentId);
  }
}

function loadMatchJoinedMembers(tournamentId) {
  const listEl = document.getElementById("md-players-list");
  if (!listEl || !tournamentId) return;
  listEl.innerHTML = '<p class="muted" style="text-align:center;">Loading players...</p>';

  db.collection("registrations")
    .where("tournamentId", "==", tournamentId)
    .get()
    .then((snap) => {
      if (snap.empty) {
        listEl.innerHTML = '<p class="muted" style="text-align:center;">Abhi koi player join nahi hua hai.</p>';
        return;
      }
      let html = "";
      let i = 1;
      snap.forEach((doc) => {
        const r = doc.data();
        html += `
          <div style="background:#140e24; border:1px solid #3b2d6b; border-radius:10px; padding:10px 12px; display:flex; align-items:center; justify-content:space-between;">
            <span style="color:#fff; font-weight:600;">${i++}. ${r.gameName || "Player"}</span>
            <span style="color:#94a3b8; font-size:12px;">Level ${r.idLevel || "-"}</span>
          </div>
        `;
      });
      listEl.innerHTML = html;
    });
}

function viewTournamentDetails(tournamentId) {
  db.collection("tournaments").doc(tournamentId).get().then((doc) => {
    if (!doc.exists) {
      alert("Tournament details nahi mili.");
      return;
    }
    const t = doc.data();
    const fee = (t.fee !== undefined ? t.fee : t.entryFee) ?? 0;
    const prize = (t.prize !== undefined ? t.prize : t.prizePool) ?? 0;
    const perKill = t.perKill ?? 0;
    const joinedCount = t.joinedCount || 0;
    const maxSlots = t.maxSlots || t.totalSlots || t.slots || (t.teamSize ? t.teamSize * 2 : 100);
    const matchTime = t.time || t.dateTime || "Soon";
    const roomId = t.roomId || "Match se 15 min pehle aayega";
    const roomPass = t.roomPassword || t.roomPass || "Match se 15 min pehle aayega";

    alert(
      "🏆 " + (t.title || "Tournament") + "\n" +
      "🎮 Game: " + (t.game || "-") + "\n" +
      "⏰ Time: " + matchTime + "\n" +
      "👥 Joined: " + joinedCount + " / " + maxSlots + "\n" +
      "💰 Entry Fee: ₹" + fee + "\n" +
      "🏅 Prize Pool: ₹" + prize + "\n" +
      "🔫 Per Kill: ₹" + perKill + "\n\n" +
      "🔑 Room ID: " + roomId + "\n" +
      "🔒 Password: " + roomPass
    );
  }).catch((err) => alert("Error: " + err.message));
}

// Fast Join: Sirf In-Game Name aur ID Level
function joinTournament(tournamentId, title, fee) {
  if (!currentUser) return alert("Pehle login karein.");

  if (currentBalance < fee) {
    alert("Aapke wallet mein kaafi balance nahi hai! Pehle paise add karein.");
    showSection("wallet");
    return;
  }

  const gameName = prompt(`"${title}" join karne ke liye apna In-Game Name daalein:`);
  if (!gameName || !gameName.trim()) return;

  const idLevelStr = prompt("Apni In-Game ID ka Level daalein (e.g. 52):");
  const idLevel = parseInt(idLevelStr, 10);
  if (isNaN(idLevel) || idLevel < 1) return alert("Sahi ID Level daalein.");

  const userRef = db.collection("users").doc(currentUser.uid);
  const regRef = db.collection("registrations").doc(tournamentId + "_" + currentUser.uid);
  const tourRef = db.collection("tournaments").doc(tournamentId);

  regRef.get().then((regDoc) => {
    if (regDoc.exists) {
      alert("Aap pehle hi is tournament mein join ho chuke hain!");
      return;
    }
    return db.runTransaction((tx) => {
      return tx.get(userRef).then((userDoc) => {
        return tx.get(tourRef).then((tourDoc) => {
          if (!tourDoc.exists) throw new Error("Tournament nahi mila.");
          const tData = tourDoc.data();
          const uData = userDoc.data();
          const balance = Number(uData.balance || 0);
          const maxSlots = Number(tData.maxSlots || 48);
          const joinedCount = Number(tData.joinedCount || 0);

          if (joinedCount >= maxSlots) throw new Error("Match full ho chuka hai.");
          if (balance < fee) throw new Error(`Insufficient balance! Match fee ₹${fee} hai.`);

          tx.update(userRef, { balance: balance - fee });
          tx.update(tourRef, { joinedCount: joinedCount + 1 });
          tx.set(regRef, {
            tournamentId: tournamentId,
            title: title,
            userId: currentUser.uid,
            email: currentUser.email,
            gameName: gameName.trim(),
            idLevel: idLevel,
            fee: fee,
            joinedAt: firebase.firestore.FieldValue.serverTimestamp()
          });
        });
      });
    }).then(() => {
      db.collection("transactions").add({
        userId: currentUser.uid,
        type: "debit",
        amount: fee,
        note: "Joined " + title + " (" + gameName.trim() + " | Lvl: " + idLevel + ")",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      alert(`Successfully Joined! 🎉\nName: ${gameName.trim()} | Level: ${idLevel}`);
      loadGamePageMatches();
    });
  }).catch((err) => alert("Error: " + err.message));
}

// ==========================================
// 5. WALLET PAYMENT & TRANSACTIONS
// ==========================================
function loadTransactions(uid) {
  db.collection("transactions")
    .where("userId", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(10)
    .onSnapshot((snapshot) => {
      const list = document.getElementById("transaction-list");
      if (!list) return;
      list.innerHTML = "";
      if (snapshot.empty) {
        list.innerHTML = '<p class="muted">Abhi koi transaction nahi hai.</p>';
        return;
      }
      snapshot.forEach((doc) => {
        const tx = doc.data();
        const color = tx.type === "credit" ? "#22c55e" : "#f87171";
        const sign = tx.type === "credit" ? "+" : "-";
        list.innerHTML +=
          '<div class="tournament-card">' +
            '<div><h4>' + tx.note + '</h4></div>' +
            '<strong style="color:' + color + ';">' + sign + '₹' + tx.amount + '</strong>' +
          '</div>';
      });
    }, () => {});
}
// ==========================================
// 6. REFERRAL LINK & DRAWER
// ==========================================
function openReferPage() {
  if (!currentUser) {
    alert("Pehle login karein!");
    return;
  }
  showSection("refer");
  const refInput = document.getElementById("my-ref-link-input");
  if (refInput) {
    refInput.value = "https://priyanshu969541.github.io/Gaming-War/?ref=" + currentUser.uid;
  }
}

function copyReferralLink() {
  if (!currentUser) {
    alert("Pehle login karein!");
    return;
  }
  const refLink = "https://priyanshu969541.github.io/Gaming-War/?ref=" + currentUser.uid;
  const btn = document.getElementById("referCopyBtn");

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(refLink).then(() => {
      if (btn) {
        btn.textContent = "COPIED ✔";
        setTimeout(() => (btn.textContent = "COPY"), 1800);
      } else {
        alert("Referral Link Copy Ho Gaya! 🎉\n\n" + refLink);
      }
    }).catch(() => {
      prompt("Apna Referral Link copy karein:", refLink);
    });
  } else {
    prompt("Apna Referral Link copy karein:", refLink);
  }
}

function shareReferralWhatsApp() {
  if (!currentUser) {
    alert("Pehle login karein!");
    return;
  }
  const refLink = "https://priyanshu969541.github.io/Gaming-War/?ref=" + currentUser.uid;
  const msg = "Gaming War par mere link se join karo! Pehle deposit par hum dono ko ₹10-₹10 bonus milega 🔥 " + refLink;
  window.open("https://wa.me/?text=" + encodeURIComponent(msg), "_blank");
}

function toggleDrawer() {
  document.getElementById("side-drawer").classList.toggle("open");
  document.getElementById("drawer-overlay").classList.toggle("open");
}

// ==========================================
// 7. TOURNAMENT HISTORY, PUBLIC MATCH RESULTS & LEADERBOARD
// ==========================================
function openTournamentHistory() {
  if (!currentUser) {
    alert("Pehle login karein!");
    return;
  }
  showSection("history");
  switchHistoryTab("upcoming");
}

function switchHistoryTab(tab) {
  currentHistoryTab = tab;
  const upBtn = document.getElementById("hist-tab-upcoming");
  const endBtn = document.getElementById("hist-tab-ended");
  if (!upBtn || !endBtn) return;

  if (tab === "upcoming") {
    upBtn.style.background = "";
    upBtn.style.boxShadow = "";
    endBtn.style.background = "#1e1b4b";
    endBtn.style.boxShadow = "none";
  } else {
    endBtn.style.background = "";
    endBtn.style.boxShadow = "";
    upBtn.style.background = "#1e1b4b";
    upBtn.style.boxShadow = "none";
  }
  loadTournamentHistory();
}

function loadTournamentHistory() {
  const listEl = document.getElementById("history-list");
  if (!listEl || !currentUser) return;
  listEl.innerHTML = '<p class="muted">Loading...</p>';

  db.collection("registrations")
    .where("userId", "==", currentUser.uid)
    .get()
    .then(async (regSnap) => {
      if (regSnap.empty) {
        listEl.innerHTML = '<p class="muted">Aapne abhi tak koi tournament join nahi kiya hai.</p>';
        return;
      }

      const joinedIds = [];
      regSnap.forEach((doc) => {
        const d = doc.data();
        if (d.tournamentId) joinedIds.push(d.tournamentId);
      });

      const htmlItems = [];
      const now = Date.now();
      const sixHours = 6 * 60 * 60 * 1000;

      for (const tId of joinedIds) {
        const tDoc = await db.collection("tournaments").doc(tId).get();
        if (!tDoc.exists) continue;
        const t = tDoc.data();
        const status = (t.status || "upcoming").toString().toLowerCase().trim();
        const matchTime = t.time || t.dateTime || (status === "ended" ? "Ended" : "Soon");
        const endedTime = t.endedAt && t.endedAt.toMillis ? t.endedAt.toMillis() : now;

        if (currentHistoryTab === "upcoming" && status !== "ended") {
          htmlItems.push(
            '<div class="tournament-card">' +
              '<div>' +
                '<h4>' + (t.title || "Tournament") + '</h4>' +
                '<p class="muted">' + (t.game || "Game") + ' · ⏰ ' + matchTime + '</p>' +
                '<p class="muted">Status: <strong style="color:#c084fc;">Upcoming</strong></p>' +
              '</div>' +
              '<button class="btn-primary" style="width:auto; padding:8px 14px; font-size:0.85rem; background:#16a34a;" onclick="viewTournamentDetails(\'' + tDoc.id + '\')">View 👁️</button>' +
            '</div>'
          );
        }

        if (currentHistoryTab === "ended" && status === "ended") {
          if (now - endedTime > sixHours) continue;

          const hoursLeft = Math.max(1, Math.ceil((sixHours - (now - endedTime)) / (60 * 60 * 1000)));
          htmlItems.push(
            '<div class="tournament-card">' +
              '<div>' +
                '<h4>' + (t.title || "Tournament") + '</h4>' +
                '<p class="muted">' + (t.game || "Game") + ' · ⏰ ' + matchTime + '</p>' +
                '<p class="muted">Status: <strong style="color:#f87171;">Ended</strong> · <span style="color:#fbbf24;">' + hoursLeft + 'h baaki</span></p>' +
              '</div>' +
              '<button class="btn-primary" style="width:auto; padding:8px 14px; font-size:0.85rem; background:#4c1d95;" onclick="showMatchResult(\'' + tDoc.id + '\')">Result 🏆</button>' +
            '</div>'
          );
        }
      }

      if (htmlItems.length === 0) {
        listEl.innerHTML = '<p class="muted">Is tab mein abhi koi tournament nahi hai.</p>';
      } else {
        listEl.innerHTML = htmlItems.join("");
      }
    }).catch((err) => {
      listEl.innerHTML = '<p class="muted">Error: ' + err.message + '</p>';
    });
}

// Public Match Result Page (Koi bhi user dekh sakta hai)
function showMatchResult(tournamentId) {
  showSection("match-result");
  db.collection("tournaments").doc(tournamentId).get().then((doc) => {
    if (!doc.exists) return;
    const t = doc.data();
    document.getElementById("mr-title").innerText = t.title || "Match Result";
    document.getElementById("mr-time").innerText = t.time || t.dateTime || "-";
    document.getElementById("mr-prize").innerText = "₹" + (t.prize ?? t.prizePool ?? 0);
    document.getElementById("mr-kill").innerText = "₹" + (t.perKill ?? 0);
    document.getElementById("mr-fee").innerText = "₹" + (t.fee ?? t.entryFee ?? 0);

    const img = document.getElementById("mr-banner-img");
    const fb = document.getElementById("mr-banner-fallback");
    if (t.bannerUrl || t.imageUrl) {
      img.src = t.bannerUrl || t.imageUrl;
      img.style.display = "block";
      fb.style.display = "none";
    } else {
      img.style.display = "none";
      fb.style.display = "block";
    }

    const results = Array.isArray(t.results) ? t.results : [];
    const winnerBody = document.getElementById("mr-winner-body");
    const allBody = document.getElementById("mr-all-body");

    if (results.length === 0) {
      winnerBody.innerHTML = `<tr><td colspan="4" style="padding:10px; color:#94a3b8;">Result abhi upload nahi hua hai.</td></tr>`;
      allBody.innerHTML = "";
      return;
    }

    const w = results[0];
    winnerBody.innerHTML = `
      <tr>
        <td style="padding:10px; font-weight:bold; color:#fbbf24;">1</td>
        <td style="padding:10px; text-align:left; font-weight:bold;">${w.name || "Player"}</td>
        <td style="padding:10px;">${w.kills || 0}</td>
        <td style="padding:10px; color:#34d399; font-weight:bold;">₹${w.winning || 0}</td>
      </tr>
    `;

    allBody.innerHTML = results.map((r, i) => `
      <tr style="border-top:1px solid #2e1a5e;">
        <td style="padding:8px;">${i + 1}</td>
        <td style="padding:8px; text-align:left;">${r.name || "Player"}</td>
        <td style="padding:8px;">${r.kills || 0}</td>
        <td style="padding:8px; color:#34d399;">₹${r.winning || 0}</td>
      </tr>
    `).join("");
  });
}

// Leaderboard (Top 20 High Winning Players)
function loadLeaderboard(filter = "overall") {
  ["overall", "monthly", "weekly"].forEach((t) => {
    const b = document.getElementById("lb-tab-" + t);
    if (!b) return;
    b.style.background = t === filter ? "#7c3aed" : "#140e24";
    b.style.color = t === filter ? "#fff" : "#94a3b8";
  });

  const podiumEl = document.getElementById("lb-podium");
  const listEl = document.getElementById("lb-list");
  const yourRankEl = document.getElementById("lb-your-rank");
  if (!listEl || !podiumEl || !yourRankEl) return;
  listEl.innerHTML = '<p class="muted" style="text-align:center;">Loading top 20 players...</p>';

  db.collection("users").orderBy("totalWinnings", "desc").limit(20).get().then((snap) => {
    const players = [];
    snap.forEach((doc) => {
      players.push({ uid: doc.id, ...doc.data() });
    });

    const top3 = players.slice(0, 3);
    podiumEl.innerHTML = top3.map((p, idx) => {
      const rank = idx + 1;
      const avatar = p.photoURL || "https://via.placeholder.com/70";
      const size = rank === 1 ? "78px" : "60px";
      const border = rank === 1 ? "#fbbf24" : (rank === 2 ? "#cbd5e1" : "#d97706");
      return `
        <div>
          <div style="font-size:${rank === 1 ? "22px" : "16px"};">${rank === 1 ? "👑" : "#" + rank}</div>
          <img src="${avatar}" style="width:${size}; height:${size}; border-radius:50%; object-fit:cover; border:3px solid ${border};" />
          <div style="color:#fff; font-weight:bold; font-size:13px; margin-top:4px;">${p.username || p.firstName || "Player"}</div>
          <div style="color:#fbbf24; font-size:12px; font-weight:bold;">₹${p.totalWinnings || 0}</div>
        </div>
      `;
    }).join("");

    const rest = players.slice(3);
    listEl.innerHTML = rest.length === 0
      ? '<p class="muted" style="text-align:center;">Abhi aur players ranked nahi hain.</p>'
      : rest.map((p, idx) => `
          <div style="background:#140e24; border:1px solid #3b2d6b; border-radius:10px; padding:10px 12px; display:flex; align-items:center; justify-content:space-between;">
            <div style="display:flex; align-items:center; gap:10px;">
              <strong style="color:#94a3b8; width:28px;">#${idx + 4}</strong>
              <img src="${p.photoURL || "https://via.placeholder.com/36"}" style="width:36px; height:36px; border-radius:50%; object-fit:cover;" />
              <span style="color:#fff; font-weight:600;">${p.username || p.firstName || "Player"}</span>
            </div>
            <strong style="color:#fbbf24;">₹${p.totalWinnings || 0}</strong>
          </div>
        `).join("");

    if (currentUser) {
      const myIdx = players.findIndex((p) => p.uid === currentUser.uid);
      const myData = myIdx >= 0 ? players[myIdx] : null;
      yourRankEl.innerHTML = `
        <span style="color:#fbbf24; font-weight:bold;">Your Rank: ${myIdx >= 0 ? "#" + (myIdx + 1) : "Not Ranked"}</span>
        <span style="color:#fff; font-weight:bold;">₹${myData ? (myData.totalWinnings || 0) : 0}</span>
      `;
    }
  });
}

// ==========================================
// 8. MANUAL UPI DEPOSIT (QR + UTR)
// ==========================================
function payViaUPI() {
  const amount = Number(document.getElementById("d-amount").value.trim());
  if (!amount || amount < 10) {
    alert("Minimum deposit ₹10 hai!");
    return;
  }
  const upiUrl = `upi://pay?pa=${ADMIN_UPI_ID}&pn=Gaming%20War&am=${amount}&cu=INR&tn=Wallet%20Deposit`;
  window.location.href = upiUrl;
}

async function submitDepositRequest() {
  if (!currentUser) return alert("Pehle login karein!");
  const amount = Number(document.getElementById("d-amount").value.trim());
  const utr = document.getElementById("d-utr").value.trim();

  if (!amount || amount < 10) return alert("Minimum deposit ₹10 hai!");
  if (!/^\d{12}$/.test(utr)) return alert("Sahi 12-digit UTR number daalein!");

  try {
    await db.collection("deposits").add({
      userId: currentUser.uid,
      userEmail: currentUser.email || "",
      amount: amount,
      utr: utr,
      status: "pending",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    document.getElementById("d-amount").value = "";
    document.getElementById("d-utr").value = "";
    alert(`₹${amount} ki deposit request submit ho gayi! Admin verify karke wallet update kar denge.`);
  } catch (err) {
    alert("Deposit Error: " + err.message);
  }
}

// ==========================================
// 9. MANUAL UPI WITHDRAWAL
// ==========================================
async function submitWithdrawRequest() {
  if (!currentUser) return alert("Pehle login karein!");
  const amount = Number(document.getElementById("withdrawAmount").value.trim());
  const upiId = document.getElementById("withdrawUpi").value.trim();

  if (!amount || amount < 50) return alert("Minimum withdrawal ₹50 hai.");
  if (!upiId || !upiId.includes("@")) return alert("Sahi UPI ID daalein (jaise 9876543210@ybl).");

  try {
    const userRef = db.collection("users").doc(currentUser.uid);
    const withdrawRef = db.collection("withdrawals").doc();

    await db.runTransaction(async (transaction) => {
      const userDoc = await transaction.get(userRef);
      const d = userDoc.exists ? userDoc.data() : {};
      const winBal = Number(d.winningBalance || 0);
      const totalBal = Number(d.balance || 0);

      if (winBal < amount) throw new Error(`Sirf Winning balance withdraw ho sakta hai! Aapka Winning balance ₹${winBal} hai.`);

      transaction.set(userRef, {
        winningBalance: winBal - amount,
        balance: Math.max(0, totalBal - amount),
        totalPayouts: firebase.firestore.FieldValue.increment(amount)
      }, { merge: true });

      transaction.set(withdrawRef, {
        userId: currentUser.uid,
        userEmail: currentUser.email || "",
        amount: amount,
        upiId: upiId,
        status: "pending",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });

    document.getElementById("withdrawAmount").value = "";
    document.getElementById("withdrawUpi").value = "";
    alert(`₹${amount} ki withdrawal request submit ho gayi! 12 ghante ke andar UPI par mil jayenge.`);
  } catch (err) {
    alert("Withdrawal Error: " + err.message);
  }
}

// ==========================================
// 10. YOUTUBE LIVE STREAM BUTTON
// ==========================================
function openYouTubeLive() {
  if (youtubeLiveUrl && youtubeLiveUrl.trim() !== "") {
    window.open(youtubeLiveUrl.trim(), "_blank");
  } else {
    alert("Abhi koi live streaming link set nahi hai! Admin Panel se YouTube link daalein.");
  }
}

// ==========================================
// 11. AUTO-SWIPE BANNER SLIDER (EVERY 6 SEC)
// ==========================================
let bannerList = [];
let currentBannerIndex = 0;
let bannerTimer = null;

function loadBannerSlider() {
  const slidesEl = document.getElementById("banner-slides");
  const dotsEl = document.getElementById("banner-dots");
  const defaultEl = document.getElementById("default-banner-content");
  if (!slidesEl || !dotsEl) return;

  db.collection("banners").orderBy("createdAt", "desc").onSnapshot((snapshot) => {
    bannerList = [];
    snapshot.forEach((doc) => {
      const b = doc.data();
      if (b.imageUrl) bannerList.push(b);
    });

    if (bannerTimer) clearInterval(bannerTimer);

    if (bannerList.length === 0) {
      slidesEl.innerHTML = "";
      dotsEl.innerHTML = "";
      if (defaultEl) defaultEl.style.display = "flex";
      return;
    }

    if (defaultEl) defaultEl.style.display = "none";
    currentBannerIndex = 0;
    renderBannerSlide(currentBannerIndex);

    if (bannerList.length > 1) {
      bannerTimer = setInterval(() => {
        currentBannerIndex = (currentBannerIndex + 1) % bannerList.length;
        renderBannerSlide(currentBannerIndex);
      }, 6000);
    }
  }, () => {});
}

function renderBannerSlide(index) {
  const slidesEl = document.getElementById("banner-slides");
  const dotsEl = document.getElementById("banner-dots");
  const b = bannerList[index];
  if (!b) return;

  slidesEl.innerHTML = `
    <img src="${b.imageUrl}"
         alt="Banner"
         onclick="${b.link ? `window.open('${b.link}', '_blank')` : "filterByGame('ALL')"}"
         style="width:100%; height:100%; object-fit:cover; border-radius:16px; cursor:pointer; transition:opacity 0.5s ease;" />
  `;

  dotsEl.innerHTML = bannerList.map((_, i) => `
    <span onclick="goToBanner(${i})"
          style="width:${i === index ? '16px' : '7px'}; height:7px; border-radius:10px;
                 background:${i === index ? '#c084fc' : 'rgba(255,255,255,0.45)'};
                 transition:all 0.3s ease; cursor:pointer;"></span>
  `).join("");
}

function goToBanner(i) {
  currentBannerIndex = i;
  renderBannerSlide(i);
}
