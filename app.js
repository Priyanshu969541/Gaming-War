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

// Yahan apni Razorpay Key ID daalein (testing ke liye rzp_test_... key)
const RAZORPAY_KEY_ID = "YOUR_RAZORPAY_KEY_ID";

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

let isSignupMode = false;
let currentUser = null;
let currentBalance = 0;

// ==========================================
// 2. NAVIGATION & LOGIN / SIGNUP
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
  const title = document.getElementById("auth-title");
  const nameInput = document.getElementById("auth-name");
  const btn = document.getElementById("btn-auth-submit");
  const toggleMsg = document.getElementById("auth-toggle-msg");
  const link = document.querySelector(".switch-text a");

  if (isSignupMode) {
    title.innerHTML = 'CREATE <span style="color:#c084fc;">ACCOUNT</span>';
    nameInput.style.display = "block";
    btn.innerText = "Sign Up Now ⚡";
    toggleMsg.innerText = "Already have an account?";
    link.innerText = "Login";
  } else {
    title.innerHTML = 'WELCOME <span style="color:#c084fc;">BACK</span>';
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
    auth.createUserWithEmailAndPassword(email, password)
      .then((cred) => {
        return db.collection("users").doc(cred.user.uid).set({
          name: name,
          email: email,
          balance: 0,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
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
// 3. AUTH STATE & DATA LOADING
// ==========================================
auth.onAuthStateChanged((user) => {
  currentUser = user;
  const authSection = document.getElementById("auth-section");
  const bottomNav = document.getElementById("bottom-nav");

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
    loadLoginBg();
  }
});

// Admin Panel se update ki gayi Login Background Image load karein
function loadLoginBg() {
  db.collection("settings").doc("app_config").get().then((doc) => {
    if (doc.exists && doc.data().loginBgUrl) {
      const authSec = document.getElementById("auth-section");
      authSec.style.backgroundImage =
        "linear-gradient(rgba(9, 6, 18, 0.65), rgba(9, 6, 18, 0.88)), url('" +
        doc.data().loginBgUrl +
        "')";
    }
  }).catch(() => {});
}

// User Profile & Real-time Wallet Balance
function loadUserProfile(uid) {
  db.collection("users").doc(uid).onSnapshot((doc) => {
    if (doc.exists) {
      const data = doc.data();
      currentBalance = data.balance || 0;
      document.getElementById("header-balance").innerText = currentBalance;
      document.getElementById("wallet-balance").innerText = currentBalance;
      document.getElementById("profile-name").innerText = data.name || "Player";
      document.getElementById("profile-email").innerText = data.email || currentUser.email;
    }
  });
}

// ==========================================
// 4. LIVE TOURNAMENTS & JOIN
// ==========================================
function loadTournaments() {
  db.collection("tournaments").orderBy("createdAt", "desc").onSnapshot((snapshot) => {
    const list = document.getElementById("tournaments-list");
    list.innerHTML = "";

    if (snapshot.empty) {
      list.innerHTML = '<p class="muted">Abhi koi live tournament nahi hai.</p>';
      return;
    }

        snapshot.forEach((doc) => {
      const t = doc.data();
      const fee = (t.fee !== undefined ? t.fee : t.entryFee) ?? 0;
      const prize = (t.prize !== undefined ? t.prize : t.prizePool) ?? 0;
      const safeTitle = (t.title || "Tournament").replace(/'/g, "\\'");

      list.innerHTML +=
        '<div class="tournament-card">' +
          '<div>' +
            '<h4>' + (t.title || "Tournament") + '</h4>' +
            '<p class="muted">' + (t.game || "Game") + ' · Fee: ₹' + fee + ' · Prize: ₹' + prize + '</p>' +
            '<p class="muted">⏰ ' + (t.time || "Soon") + '</p>' +
          '</div>' +
          '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem;" onclick="joinTournament(\'' + doc.id + '\', \'' + safeTitle + '\', ' + fee + ')">Join</button>' +
        '</div>';
    });
    
  });
}

function joinTournament(tournamentId, title, fee) {
  if (!currentUser) return;
  if (currentBalance < fee) {
    alert("Aapke wallet mein kaafi balance nahi hai! Pehle paise add karein.");
    showSection("wallet");
    return;
  }

  if (!confirm(title + " join karne ke liye ₹" + fee + " katenge. Continue karein?")) return;

  const userRef = db.collection("users").doc(currentUser.uid);
  const regRef = db.collection("registrations").doc(tournamentId + "_" + currentUser.uid);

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
        transaction.set(regRef, {
          tournamentId: tournamentId,
          title: title,
          userId: currentUser.uid,
          email: currentUser.email,
          fee: fee,
          joinedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
    }).then(() => {
      db.collection("transactions").add({
        userId: currentUser.uid,
        type: "debit",
        amount: fee,
        note: "Joined " + title,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      alert("Successfully Joined! 🎉");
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
    prefill: {
      email: currentUser ? currentUser.email : ""
    },
    theme: {
      color: "#9333ea"
    },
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
            '<div>' +
              '<h4>' + tx.note + '</h4>' +
            '</div>' +
            '<strong style="color:' + color + ';">' + sign + '₹' + tx.amount + '</strong>' +
          '</div>';
      });
    }, () => {});
}
function toggleDrawer() {
  document.getElementById("side-drawer").classList.toggle("open");
  document.getElementById("drawer-overlay").classList.toggle("open");
}
let selectedGame = "ALL";

function filterByGame(gameName) {
  selectedGame = gameName;
  loadTournaments();
  // Smoothly scroll to tournaments list
  const listEl = document.getElementById("tournaments-list");
  if (listEl) listEl.scrollIntoView({ behavior: "smooth" });
}

// loadTournaments() ko override karke filter support dena
function loadTournaments() {
  db.collection("tournaments").orderBy("createdAt", "desc").onSnapshot((snapshot) => {
    const list = document.getElementById("tournaments-list");
    list.innerHTML = "";

    let count = 0;
    snapshot.forEach((doc) => {
      const t = doc.data();
      if (selectedGame !== "ALL" && t.game !== selectedGame) return;

      count++;
      const fee = (t.fee !== undefined ? t.fee : t.entryFee) ?? 0;
      const prize = (t.prize !== undefined ? t.prize : t.prizePool) ?? 0;
      const safeTitle = (t.title || "Tournament").replace(/'/g, "\\'");

      list.innerHTML +=
        '<div class="tournament-card">' +
          '<div>' +
            '<h4>' + (t.title || "Tournament") + '</h4>' +
            '<p class="muted">' + (t.game || "Game") + ' · Fee: ₹' + fee + ' · Prize: ₹' + prize + '</p>' +
            '<p class="muted">⏰ ' + (t.time || "Soon") + '</p>' +
          '</div>' +
          '<button class="btn-primary" style="width:auto; padding:8px 16px; font-size:0.85rem;" onclick="joinTournament(\'' + doc.id + '\', \'' + safeTitle + '\', ' + fee + ')">Join</button>' +
        '</div>';
    });

    if (count === 0) {
      list.innerHTML = '<p class="muted">' + (selectedGame === "ALL" ? "Abhi koi live tournament nahi hai." : selectedGame + " ka abhi koi match nahi hai.") + '</p>';
    }
  });
}
