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
// 3. AUTH STATE & BRANDING / GAMES LOADING
// ==========================================
auth.onAuthStateChanged((user) => {
  currentUser = user;
  const authSection = document.getElementById("auth-section");
  const bottomNav = document.getElementById("bottom-nav");

  loadAppBranding();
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

    const bannerEl = document.getElementById("home-banner");
    if (bannerEl && data.bannerUrl) {
      bannerEl.src = data.bannerUrl;
      bannerEl.style.display = "block";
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
// 4. TOURNAMENTS, JOINED COUNT, BGMI ID JOIN & VIEW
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
            if (selectedGame !== "ALL" && t.game !== selectedGame) return;

            count++;
            const fee = (t.fee !== undefined ? t.fee : t.entryFee) ?? 0;
            const prize = (t.prize !== undefined ? t.prize : t.prizePool) ?? 0;
            const perKill = t.perKill ?? 0;
            const joinedCount = t.joinedCount || 0;
            const maxSlots = t.slots || 100;
            const safeTitle = (t.title || "Tournament").replace(/'/g, "\\'");
            const isJoined = joinedTournamentIds.has(doc.id);

            const actionButton = isJoined
              ? '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem; background:#16a34a;" onclick="viewTournamentDetails(\'' + doc.id + '\')">View 👁️</button>'
              : '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem;" onclick="joinTournament(\'' + doc.id + '\', \'' + safeTitle + '\', ' + fee + ')">Join</button>';

            list.innerHTML +=
              '<div class="tournament-card">' +
                '<div>' +
                  '<h4>' + (t.title || "Tournament") + '</h4>' +
                  '<p class="muted">' + (t.game || "Game") + ' · Fee: ₹' + fee + ' · Prize: ₹' + prize + ' · Kill: ₹' + perKill + '</p>' +
                  '<p class="muted">⏰ ' + (t.time || "Soon") + ' · 👥 <strong style="color:#c084fc;">' + joinedCount + '/' + maxSlots + ' Joined</strong></p>' +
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
    const maxSlots = t.slots || 100;
    const roomId = t.roomId || "Match se 15 min pehle aayega";
    const roomPass = t.roomPassword || "Match se 15 min pehle aayega";

    alert(
      "🏆 " + (t.title || "Tournament") + "\n" +
      "🎮 Game: " + (t.game || "-") + "\n" +
      "⏰ Time: " + (t.time || "Soon") + "\n" +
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

  if (!confirm(title + " join karne ke liye ₹" + fee + " katenge.\nGame ID: " + cleanGameId + "\n\nContinue karein?")) return;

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
          fee: fee,
          joinedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
    }).then(() => {
      db.collection("transactions").add({
        userId: currentUser.uid,
        type: "debit",
        amount: fee,
        note: "Joined " + title + " (ID: " + cleanGameId + ")",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      alert("Successfully Joined! 🎉\nAapki Game ID: " + cleanGameId);
    });
  }).catch((err) => alert("Error: " + err.message));
}

// ==========================================
// 5. WALLET PAYMENT (RAZORPAY)
// ==========================================
function startWalletPayment() {
  const amount = parseInt(document.getElementById("add-amount").value);
  if (isNaN(amount) || amount < 10) {
    alert("Minimum ₹10 add kar sakte hain!");
    return;
  }
  if (!RAZORPAY_KEY_ID || RAZORPAY_KEY_ID === "YOUR_RAZORPAY_KEY_ID") {
    alert("Pehle app.js mein apni RAZORPAY_KEY_ID set karein!");
    return;
  }

  const options = {
    key: RAZORPAY_KEY_ID,
    amount: amount * 100,
    currency: "INR",
    name: "Gaming War",
    description: "Add Money to Wallet",
    prefill: { email: currentUser ? currentUser.email : "" },
    theme: { color: "#9333ea" },
    handler: function (response) {
      addMoneyToWallet(amount, response.razorpay_payment_id);
    }
  };

  const rzp = new Razorpay(options);
  rzp.open();
}

function addMoneyToWallet(amount, paymentId) {
  const userRef = db.collection("users").doc(currentUser.uid);
  userRef.update({
    balance: firebase.firestore.FieldValue.increment(amount)
  }).then(() => {
    return db.collection("transactions").add({
      userId: currentUser.uid,
      type: "credit",
      amount: amount,
      note: "Added via Razorpay (" + paymentId + ")",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  }).then(() => {
    document.getElementById("add-amount").value = "";
    alert("₹" + amount + " wallet mein add ho gaye! 💰");
  }).catch((err) => alert("Wallet Update Error: " + err.message));
}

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
      alert("Referral Link Copy Ho Gaya! 🎉\n\n" + refLink + "\n\nIse doston ko bhejein — har signup par aapko ₹20 aur unhe ₹10 milenge!");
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
// 7. TOURNAMENT HISTORY (UPCOMING & ENDED) + RESULTS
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

  if (tab === "upcoming") {
    upBtn.style.background = "";
    endBtn.style.background = "#1e1b4b";
  } else {
    endBtn.style.background = "";
    upBtn.style.background = "#1e1b4b";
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
      for (const tId of joinedIds) {
        const tDoc = await db.collection("tournaments").doc(tId).get();
        if (!tDoc.exists) continue;
        const t = tDoc.data();
        const status = t.status || "upcoming";

        if (currentHistoryTab === "upcoming" && status !== "ended") {
          htmlItems.push(
            '<div class="tournament-card">' +
              '<div>' +
                '<h4>' + (t.title || "Tournament") + '</h4>' +
                '<p class="muted">' + (t.game || "Game") + ' · ⏰ ' + (t.time || "Soon") + '</p>' +
                '<p class="muted">Status: <strong style="color:#c084fc;">Upcoming</strong></p>' +
              '</div>' +
              '<button class="btn-primary" style="width:auto; padding:8px 14px; font-size:0.85rem; background:#16a34a;" onclick="viewTournamentDetails(\'' + tDoc.id + '\')">View 👁️</button>' +
            '</div>'
          );
        }

        if (currentHistoryTab === "ended" && status === "ended") {
                    const safeTitle = (t.title || "Tournament").replace(/'/g, "\\'");
          htmlItems.push(
            '<div class="tournament-card">' +
              '<div>' +
                '<h4>' + (t.title || "Tournament") + '</h4>' +
                '<p class="muted">' + (t.game || "Game") + ' · ⏰ ' + (t.time || "Ended") + '</p>' +
                '<p class="muted">Status: <strong style="color:#4ade80;">Ended ✅</strong></p>' +
              '</div>' +
              '<button class="btn-primary" style="width:auto; padding:8px 14px; font-size:0.85rem; background:#ca8a04;" onclick="showMatchResult(\'' + tDoc.id + '\', \'' + safeTitle + '\')">Show Result 🏆</button>' +
            '</div>'
          );
        }
      }

      if (htmlItems.length === 0) {
        listEl.innerHTML = '<p class="muted">' + (currentHistoryTab === "upcoming" ? "Koi upcoming joined match nahi hai." : "Abhi koi joined match end nahi hua hai.") + '</p>';
      } else {
        listEl.innerHTML = htmlItems.join("");
      }
    })
    .catch((err) => {
      listEl.innerHTML = '<p class="muted">Error: ' + err.message + '</p>';
    });
}

function showMatchResult(tournamentId, title) {
  db.collection("registrations")
    .where("tournamentId", "==", tournamentId)
    .get()
    .then((snap) => {
      if (snap.empty) {
        alert("Is match ka koi result data nahi mila.");
        return;
      }

      const players = [];
      snap.forEach((doc) => {
        const r = doc.data();
        players.push({
          name: r.gameId || r.email || "Player",
          kills: r.kills || 0,
          winnings: r.winnings || 0
        });
      });

      players.sort((a, b) => (b.winnings - a.winnings) || (b.kills - a.kills));

      let text = "🏆 " + title + " — Final Results\n\n";
      players.forEach((p, i) => {
        text += (i + 1) + ". " + p.name + "  |  Kills: " + p.kills + "  |  ₹" + p.winnings + "\n";
      });
      alert(text);
    })
    .catch((err) => alert("Result Error: " + err.message));
}

// ==========================================
// MANUAL UPI DEPOSIT SYSTEM (mrpriyanshu9836@nyes)
// ==========================================

// Direct PhonePe / Paytm / GPay / Navi kholne ka function
function payViaUPI() {
  const amount = parseInt(document.getElementById("d-amount").value);
  if (isNaN(amount) || amount < 10) {
    alert("Pehle kam se kam ₹10 amount daalein!");
    return;
  }

  const upiId = "mrpriyanshu9836@nyes";
  const name = encodeURIComponent("Gaming War");
  const note = encodeURIComponent("Wallet Add Money");

  const upiUrl = `upi://pay?pa=${upiId}&pn=${name}&am=${amount}&cu=INR&tn=${note}`;
  window.location.href = upiUrl;
}

// UTR Submit karke Admin ko request bhejne ka function
async function submitDepositRequest() {
  const user = firebase.auth().currentUser;
  if (!user) return alert("Pehle login karein!");

  const amount = parseInt(document.getElementById("d-amount").value);
  const utr = document.getElementById("d-utr").value.trim();

  if (isNaN(amount) || amount < 10) {
    return alert("Minimum ₹10 add kar sakte hain!");
  }
  if (!/^\d{12}$/.test(utr)) {
    return alert("Sahi 12-digit UTR number daalein!");
  }

  try {
    // Check karein ki same UTR pehle use toh nahi hua
    const existing = await db.collection("deposits").where("utr", "==", utr).get();
    if (!existing.empty) {
      return alert("Yeh UTR number pehle hi submit ho chuka hai!");
    }

    const userDoc = await db.collection("users").doc(user.uid).get();
    const userName = userDoc.exists ? (userDoc.data().name || "Player") : "Player";

    await db.collection("deposits").add({
      userId: user.uid,
      userName: userName,
      userEmail: user.email || "",
      amount: amount,
      utr: utr,
      status: "pending",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    alert("Request bhej di gayi! Admin verify karke wallet mein ₹" + amount + " add kar denge. ✅");
    document.getElementById("d-amount").value = "";
    document.getElementById("d-utr").value = "";
  } catch (err) {
    alert("Error: " + err.message);
  }
}
async function submitWithdrawRequest() {
  const user = firebase.auth().currentUser;
  if (!user) {
    alert("Pehle login karein!");
    return;
  }

  const amount = Number(document.getElementById("withdrawAmount").value.trim());
  const upiId = document.getElementById("withdrawUpi").value.trim();

  if (!amount || amount < 50) {
    alert("Minimum withdrawal ₹50 hai.");
    return;
  }
  if (!upiId || !upiId.includes("@")) {
    alert("Sahi UPI ID daalein (jaise 9876543210@ybl).");
    return;
  }

  try {
    const userRef = db.collection("users").doc(user.uid);
    const withdrawRef = db.collection("withdrawals").doc();

    await db.runTransaction(async (transaction) => {
      const userDoc = await transaction.get(userRef);
      const currentBalance = userDoc.exists ? Number(userDoc.data().balance || 0) : 0;

      if (currentBalance < amount) {
        throw new Error(`Aapke wallet mein sirf ₹${currentBalance} hain!`);
      }

      // 1. Wallet se amount cut karein
      transaction.set(userRef, {
        balance: currentBalance - amount
      }, { merge: true });

      // 2. Withdrawal request create karein
      transaction.set(withdrawRef, {
        userId: user.uid,
        userName: user.displayName || "Player",
        userEmail: user.email || "",
        amount: amount,
        upiId: upiId,
        status: "pending",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });

    alert(`₹${amount} ki withdrawal request submit ho gayi! 24 ghante mein UPI par mil jayenge.`);
    document.getElementById("withdrawAmount").value = "";
    document.getElementById("withdrawUpi").value = "";
  } catch (err) {
    alert("Error: " + err.message);
  }
}
