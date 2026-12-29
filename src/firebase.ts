import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'

export const SUPER_ADMIN_EMAIL = 'rndbitac@gmail.com'

export const isStandaloneMode = import.meta.env.MODE === 'standalone'

const firebaseConfig = {
  apiKey: 'AIzaSyAg-YWagnqTZEtEhvwKdot0tM7maxLt--M',
  authDomain: 'bitac-cnc-simulator.firebaseapp.com',
  projectId: 'bitac-cnc-simulator',
  storageBucket: 'bitac-cnc-simulator.firebasestorage.app',
  messagingSenderId: '254023395790',
  appId: '1:254023395790:web:752b2223eaab2d087ee39f',
}

export const app: FirebaseApp | null = isStandaloneMode ? null : initializeApp(firebaseConfig)
export const auth: Auth | null = app ? getAuth(app) : null
export const db: Firestore | null = app ? getFirestore(app) : null
export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })
