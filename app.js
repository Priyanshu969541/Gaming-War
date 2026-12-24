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

let isSignupMode = false;
let currentUser = null;
let currentBalance = 0;
let selectedGame = "ALL";
let unsubscribeTournaments = null;
let joinedTournamentIds = new Set();
let currentHistoryTab = "upcoming";
let youtubeLiveUrl = "";

// URL se Referral ID (?ref=USER_UID) pakdein
const urlParams = new URLSearchParams(window.location.search);
const referredByUid = urlParams.get("ref");
if (referredByUid) {
  localStorage.setItem("gw_referred_by", referredByUid);
}

// ==========================================
// 2. NAVIGATION & LOGIN / SIGNUP (WITH REFERRAL)
// ==========================================
function showSection(sectionId) {
  document.querySelectorAll(".section").forEach((sec) => {
    sec.style.display = "none";
  });
  const target = document.getElementById(sectionId + "-section");
  if (target) target.style.display = "block";
}

function toggleAuthMode() {
  isSignupMode = !isSignupMode;
  const nameInput = document.getElementById("auth-name");
  const btn = document.getElementById("btn-auth-submit");
  const toggleMsg = document.getElementById("auth-toggle-msg");
  const link = document.querySelector(".switch-text a");

  if (isSignupMode) {
    nameInput.style.display = "block";
    btn.innerText = "Sign Up Now ⚡";
    toggleMsg.innerText = "Already have an account?";
    link.innerText = "Login";
  } else {
    nameInput.style.display = "none";
    btn.innerText = "Login Now ⚡";
    toggleMsg.innerText = "Don't have an account?";
    link.innerText = "Create Account";
  }
}

function handleAuth() {
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const name = document.getElementById("auth-name").value.trim();

  if (!email || !password) {
    alert("Email aur password dono daalein!");
    return;
  }

  if (isSignupMode) {
    if (!name) return alert("Apna naam daalein!");
    const refUid = localStorage.getItem("gw_referred_by") || null;

    auth.createUserWithEmailAndPassword(email, password)
      .then((cred) => {
        const newUserUid = cred.user.uid;
        const welcomeBonus = refUid ? 10 : 0;

        return db.collection("users").doc(newUserUid).set({
          name: name,
          email: email,
          balance: welcomeBonus,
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
              note: "Referral Bonus (" + name + " joined)",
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
      .catch((err) => alert("Signup Error: " + err.message));
  } else {
    auth.signInWithEmailAndPassword(email, password)
      .catch((err) => alert("Login Error: " + err.message));
  }
}

function logoutUser() {
  auth.signOut();
}

// ==========================================
// 3. AUTH STATE & BRANDING / GAMES / BANNERS
// ==========================================
auth.onAuthStateChanged((user) => {
  currentUser = user;
  const authSection = document.getElementById("auth-section");
  const bottomNav = document.getElementById("bottom-nav");

  loadAppBranding();
  loadBannerSlider();
  loadDynamicGames();

  if (user) {
    authSection.style.display = "none";
    bottomNav.style.display = "flex";
    showSection("home");
    loadUserProfile(user.uid);
    loadTournaments();
    loadTransactions(user.uid);
  } else {
    authSection.style.display = "flex";
    bottomNav.style.display = "none";
    document.querySelectorAll(".section").forEach((s) => (s.style.display = "none"));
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

function loadUserProfile(uid) {
  db.collection("users").doc(uid).onSnapshot((doc) => {
    if (doc.exists) {
      const data = doc.data();
      currentBalance = data.balance || 0;
      document.getElementById("header-balance").innerText = currentBalance;
      document.getElementById("wallet-balance").innerText = currentBalance;
      document.getElementById("profile-name").innerText = data.name || "Player";
      document.getElementById("profile-email").innerText = data.email || currentUser.email;
      const homeName = document.getElementById("home-user-name");
      if (homeName) homeName.innerText = data.name || "Player";
      const drawerName = document.getElementById("drawer-name");
      if (drawerName) drawerName.innerText = data.name || "Player";
    }
  });
}

// ==========================================
// 4. TOURNAMENTS (ENTRY FEE BUTTON ₹X / FREE)
// ==========================================
function filterByGame(gameName) {
  selectedGame = gameName;
  loadTournaments();
  const listEl = document.getElementById("tournaments-list");
  if (listEl) listEl.scrollIntoView({ behavior: "smooth" });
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
        if ((t.status || "upcoming").toString().toLowerCase().trim() === "ended") return;
        
        if (data.tournamentId) joinedTournamentIds.add(data.tournamentId);
      });

      unsubscribeTournaments = db.collection("tournaments")
        .orderBy("createdAt", "desc")
        .onSnapshot((snapshot) => {
          const list = document.getElementById("tournaments-list");
          list.innerHTML = "";

          let count = 0;
          snapshot.forEach((doc) => {
            const t = doc.data();
            if (selectedGame !== "ALL") {
  if (selectedGame.toUpperCase() === "TDM") {
    if ((t.type || "").toUpperCase() !== "TDM") return;
  } else {
    if (t.game !== selectedGame) return;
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

            const btnLabel = fee > 0 ? ("₹" + fee) : "FREE";
            const actionButton = isJoined
              ? '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem; background:#16a34a;" onclick="viewTournamentDetails(\'' + doc.id + '\')">View 👁️</button>'
              : '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem;" onclick="joinTournament(\'' + doc.id + '\', \'' + safeTitle + '\', ' + fee + ')">' + btnLabel + '</button>';

            list.innerHTML +=
              '<div class="tournament-card">' +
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

function joinTournament(tournamentId, title, fee) {
  if (!currentUser) return;
  if (currentBalance < fee) {
    alert("Aapke wallet mein kaafi balance nahi hai! Pehle paise add karein.");
    showSection("wallet");
    return;
  }

  const gameId = prompt(title + " join karne ke liye apni Game / BGMI ID (Character ID) daalein:");
  if (!gameId || gameId.trim().length < 4) {
    alert("Sahi Game / BGMI ID daalna zaroori hai!");
    return;
  }
  const cleanGameId = gameId.trim();

  const gameName = prompt("Apna Game Name (In-Game Name) daalein:");
  if (!gameName || gameName.trim().length < 2) {
    alert("Sahi Game Name daalna zaroori hai!");
    return;
  }
  const cleanGameName = gameName.trim();

  const levelInput = prompt("Apni Game ID ka Level daalein (Minimum Level 45):");
  if (levelInput === null) return;
  const idLevel = parseInt(levelInput.trim(), 10);

  if (isNaN(idLevel) || idLevel < 45) {
    alert("Maaf kijiye! Is tournament ko join karne ke liye ID Level kam se kam 45 hona chahiye.");
    return;
  }

  if (!confirm(
    title + " join karne ke liye ₹" + fee + " katenge.\n" +
    "Game ID: " + cleanGameId + "\n" +
    "Game Name: " + cleanGameName + "\n" +
    "ID Level: " + idLevel + "\n\nContinue karein?"
  )) return;
// ==========================================
// 4. TOURNAMENTS (ENTRY FEE BUTTON ₹X / FREE)
// ==========================================
function filterByGame(gameName) {
  selectedGame = gameName;
  loadTournaments();
  const listEl = document.getElementById("tournaments-list");
  if (listEl) listEl.scrollIntoView({ behavior: "smooth" });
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
          list.innerHTML = "";

          let count = 0;
          snapshot.forEach((doc) => {
            const t = doc.data();

            // 1. Ended match ko Home screen ki Upcoming list se hatayein
            if ((t.status || "upcoming").toString().toLowerCase().trim() === "ended") return;

            // 2. TDM card aur baaki Game cards ka sahi filter
            if (selectedGame !== "ALL") {
              if (selectedGame.toUpperCase() === "TDM") {
                if ((t.type || "").toUpperCase() !== "TDM") return;
              } else {
                if (t.game !== selectedGame) return;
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

            const btnLabel = fee > 0 ? ("₹" + fee) : "FREE";
            const actionButton = isJoined
              ? '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem; background:#16a34a;" onclick="viewTournamentDetails(\'' + doc.id + '\')">View 👁️</button>'
              : '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem;" onclick="joinTournament(\'' + doc.id + '\', \'' + safeTitle + '\', ' + fee + ')">' + btnLabel + '</button>';

            list.innerHTML +=
              '<div class="tournament-card">' +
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
// ==========================================
// 4. TOURNAMENTS (ENTRY FEE BUTTON ₹X / FREE)
// ==========================================
function filterByGame(gameName) {
  selectedGame = gameName;
  loadTournaments();
  const listEl = document.getElementById("tournaments-list");
  if (listEl) listEl.scrollIntoView({ behavior: "smooth" });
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
          list.innerHTML = "";

          let count = 0;
          snapshot.forEach((doc) => {
            const t = doc.data();

            // 1. Ended match ko Home screen ki Upcoming list se hatayein
            if ((t.status || "upcoming").toString().toLowerCase().trim() === "ended") return;

            // 2. TDM card aur baaki Game cards ka sahi filter
            if (selectedGame !== "ALL") {
              if (selectedGame.toUpperCase() === "TDM") {
                if ((t.type || "").toUpperCase() !== "TDM") return;
              } else {
                if (t.game !== selectedGame) return;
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

            const btnLabel = fee > 0 ? ("₹" + fee) : "FREE";
            const actionButton = isJoined
              ? '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem; background:#16a34a;" onclick="viewTournamentDetails(\'' + doc.id + '\')">View 👁️</button>'
              : '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem;" onclick="joinTournament(\'' + doc.id + '\', \'' + safeTitle + '\', ' + fee + ')">' + btnLabel + '</button>';

            list.innerHTML +=
              '<div class="tournament-card">' +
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

function joinTournament(tournamentId, title, fee) {
  if (!currentUser) return;
  if (currentBalance < fee) {
    alert("Aapke wallet mein kaafi balance nahi hai! Pehle paise add karein.");
    showSection("wallet");
    return;
  }

  const gameId = prompt(title + " join karne ke liye apni Game / BGMI ID (Character ID) daalein:");
  if (!gameId || gameId.trim().length < 4) {
    alert("Sahi Game / BGMI ID daalna zaroori hai!");
    return;
  }
  const cleanGameId = gameId.trim();

  const gameName = prompt("Apna Game Name (In-Game Name) daalein:");
  if (!gameName || gameName.trim().length < 2) {
    alert("Sahi Game Name daalna zaroori hai!");
    return;
  }
  const cleanGameName = gameName.trim();

  const levelInput = prompt("Apni Game ID ka Level daalein (Minimum Level 45):");
  if (levelInput === null) return;
  const idLevel = parseInt(levelInput.trim(), 10);

  if (isNaN(idLevel) || idLevel < 45) {
    alert("Maaf kijiye! Is tournament ko join karne ke liye ID Level kam se kam 45 hona chahiye.");
    return;
  }

  if (!confirm(
    title + " join karne ke liye ₹" + fee + " katenge.\n" +
    "Game ID: " + cleanGameId + "\n" +
    "Game Name: " + cleanGameName + "\n" +
    "ID Level: " + idLevel + "\n\nContinue karein?"
  )) return;

  const userRef = db.collection("users").doc(currentUser.uid);
  const regRef = db.collection("registrations").doc(tournamentId + "_" + currentUser.uid);
  const tournamentRef = db.collection("tournaments").doc(tournamentId);

  regRef.get().then((regDoc) => {
    if (regDoc.exists) {
      alert("Aap pehle hi is tournament mein join ho chuke hain!");
      return;
    }
    return db.runTransaction((transaction) => {
      return transaction.get(userRef).then((userDoc) => {
        const bal = userDoc.data().balance || 0;
        if (bal < fee) throw new Error("Balance kam hai!");

        transaction.update(userRef, { balance: bal - fee });
        transaction.update(tournamentRef, {
          joinedCount: firebase.firestore.FieldValue.increment(1)
        });
        transaction.set(regRef, {
          tournamentId: tournamentId,
          title: title,
          userId: currentUser.uid,
          email: currentUser.email,
          gameId: cleanGameId,
          gameName: cleanGameName,
          idLevel: idLevel,
          fee: fee,
          joinedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
    }).then(() => {
      db.collection("transactions").add({
        userId: currentUser.uid,
        type: "debit",
        amount: fee,
        note: "Joined " + title + " (" + cleanGameName + " | ID: " + cleanGameId + " | Lvl: " + idLevel + ")",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      alert("Successfully Joined! 🎉\nGame Name: " + cleanGameName + "\nID: " + cleanGameId + "\nLevel: " + idLevel);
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
function copyReferralLink() {
  if (!currentUser) {
    alert("Pehle login karein!");
    return;
  }
  const refLink = "https://priyanshu969541.github.io/Gaming-War/?ref=" + currentUser.uid;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(refLink).then(() => {
      alert("Referral Link Copy Ho Gaya! 🎉\n\n" + refLink);
    }).catch(() => {
      prompt("Apna Referral Link copy karein:", refLink);
    });
  } else {
    prompt("Apna Referral Link copy karein:", refLink);
  }
}

function toggleDrawer() {
  document.getElementById("side-drawer").classList.toggle("open");
  document.getElementById("drawer-overlay").classList.toggle("open");
}

 // ==========================================
// 7. TOURNAMENT HISTORY & MATCH RESULTS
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
          // 6 ghante baad history se apne aap hat jayega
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

function showMatchResult(tournamentId) {
  if (!currentUser) return;
  const regRef = db.collection("registrations").doc(tournamentId + "_" + currentUser.uid);

  regRef.get().then((doc) => {
    if (!doc.exists) {
      alert("Aapka result record nahi mila.");
      return;
    }
    const r = doc.data();
    const kills = r.kills || 0;
    const winnings = r.winnings || 0;
    const creditStatus = r.credited
      ? "✅ Wallet mein Credit ho chuki hai"
      : (winnings > 0 ? "⏳ Verification Pending" : "No Winning Amount");

    alert(
      "🏆 Match Result: " + (r.title || "Tournament") + "\n\n" +
      "🎮 Game Name: " + (r.gameName || "-") + "\n" +
      "🆔 Game ID: " + (r.gameId || "-") + "\n" +
      "🔫 Total Kills: " + kills + "\n" +
      "💰 Total Winning: ₹" + winnings + "\n" +
      "📌 Status: " + creditStatus
    );
  }).catch((err) => {
    alert("Result load error: " + err.message);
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
      const bal = userDoc.exists ? Number(userDoc.data().balance || 0) : 0;
      if (bal < amount) throw new Error(`Aapke wallet mein sirf ₹${bal} hain!`);

      transaction.set(userRef, { balance: bal - amount }, { merge: true });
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
    alert(`₹${amount} ki withdrawal request submit ho gayi! 24 ghante mein UPI par mil jayenge.`);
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
