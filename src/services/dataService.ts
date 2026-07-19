
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import {
  getFirestore,
  collection,
  getDocs,
  doc,
  setDoc,
  query,
  getDoc,
  deleteDoc,
  terminate,
  clearIndexedDbPersistence,
  getDocFromServer,
  writeBatch
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth = getAuth(app);

export { app as firebaseApp, auth, firebaseConfig };

// Test connection to Firestore
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log("Firestore connection successful.");
  } catch (error: any) {
    console.error("Firestore connection test failed:", error);
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("ERRO DE CONEXÃO: O cliente está offline. Verifique sua conexão com a internet ou as permissões do Firebase (firestore.rules).");
    } else {
      console.error("ERRO DE CONEXÃO FIREBASE:", error.message);
    }
  }
}
// Só testa a conexão depois que houver um usuário autenticado — antes disso,
// firestore.rules bloqueia a leitura (request.auth != null) e o teste falharia
// com permission-denied mesmo com o Firestore saudável.
onAuthStateChanged(auth, (user) => {
  if (user) {
    testConnection();
  }
});

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo?: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Habilitar persistência offline para maior estabilidade
// if (typeof window !== "undefined") {
//   enableMultiTabIndexedDbPersistence(db).catch((err) => {
//     if (err.code === 'failed-precondition') {
//       console.warn("Persistência falhou: múltiplas abas abertas.");
//     } else if (err.code === 'unimplemented') {
//       console.warn("Persistência não suportada pelo navegador.");
//     }
//   });
// }

export const STORAGE_KEYS = {
  CLIENTS: 'clients',
  ARCHITECTS: 'architects',
  MATERIALS: 'materials',
  ITEMS: 'items',
  QUOTES: 'quotes',
  FINANCE: 'finance_config',
  USERS: 'users',
  COMPANY: 'company_data',
  PRODUCTION: 'production_tasks',
  BANK_ACCOUNTS: 'bank_accounts',
  CHART_OF_ACCOUNTS: 'chart_of_accounts',
  PAYABLES: 'payables',
  RECEIVABLES: 'receivables'
};

// Função auxiliar para retry
const withRetry = async <T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    if (retries <= 0) throw error;
    await new Promise(resolve => setTimeout(resolve, delay));
    return withRetry(fn, retries - 1, delay * 2);
  }
};

// Helper para remover valores undefined (não suportados pelo Firestore)
const cleanDataForFirestore = (obj: any): any => {
  if (Array.isArray(obj)) {
    return obj
      .filter(v => v !== undefined)
      .map(cleanDataForFirestore);
  } else if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj)
        .filter(([_, v]) => v !== undefined)
        .map(([k, v]) => [k, cleanDataForFirestore(v)])
    );
  }
  return obj;
};

export const DataService = {
  getCollection: async <T>(key: string): Promise<T[]> => {
    try {
      const colRef = collection(db, key);
      const q = query(colRef);
      
      const querySnapshot = await withRetry(() => getDocs(q));
      
      const data: T[] = [];
      querySnapshot.forEach((doc) => {
        data.push({ id: doc.id, ...doc.data() } as T);
      });
      return data;
    } catch (error: any) {
      if (error.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.LIST, key);
      }
      console.error(`Cloud Error (getCollection ${key}):`, error);
      alert(`Erro ao carregar dados (${key}): ${error.message}. Seus dados não foram apagados, mas houve um erro de conexão ou limite de cota do Firebase.`);
      return [];
    }
  },

  getDoc: async <T>(key: string, id: string, fallback: T): Promise<T> => {
    try {
      const docRef = doc(db, key, id);
      const docSnap = await withRetry(() => getDoc(docRef));
      if (docSnap.exists()) return docSnap.data() as T;
    } catch (error: any) {
      if (error.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.GET, `${key}/${id}`);
      }
      console.error(`Cloud Error (getDoc ${key}):`, error);
      alert(`Erro ao carregar documento (${key}): ${error.message}.`);
    }
    return fallback;
  },

  syncItem: async <T extends { id: string | number }>(key: string, item: T): Promise<void> => {
    try {
      if (!item.id) throw new Error("ID obrigatório para sincronização em nuvem.");
      
      const cleanItem = cleanDataForFirestore(item);
      const docRef = doc(db, key, String(item.id));
      await withRetry(() => setDoc(docRef, cleanItem, { merge: true }));
    } catch (error: any) {
      if (error.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.WRITE, `${key}/${item.id}`);
      }
      console.error(`Cloud Error (syncItem ${key}):`, error);
      throw error;
    }
  },

  // Grava vários itens (em coleções iguais ou diferentes) atomicamente: ou todos são
  // aplicados, ou nenhum é — evita estados parcialmente gravados quando uma operação
  // depende de mais de um documento (ex.: confirmar entrega grava a tarefa E o orçamento).
  batchSync: async (items: { key: string; item: { id: string | number } & Record<string, any> }[]): Promise<void> => {
    try {
      await withRetry(async () => {
        const batch = writeBatch(db);
        for (const { key, item } of items) {
          if (!item.id) throw new Error("ID obrigatório para sincronização em nuvem.");
          const cleanItem = cleanDataForFirestore(item);
          const docRef = doc(db, key, String(item.id));
          batch.set(docRef, cleanItem, { merge: true });
        }
        await batch.commit();
      });
    } catch (error: any) {
      if (error.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.WRITE, items.map(i => `${i.key}/${i.item.id}`).join(', '));
      }
      console.error(`Cloud Error (batchSync):`, error);
      throw error;
    }
  },

  deleteItem: async (key: string, id: string): Promise<void> => {
    try {
      const docRef = doc(db, key, id);
      await withRetry(() => deleteDoc(docRef));
    } catch (error: any) {
      if (error.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.DELETE, `${key}/${id}`);
      }
      console.error(`Cloud Error (deleteItem ${key}):`, error);
      throw error;
    }
  },

  saveConfig: async (key: string, id: string, data: any): Promise<void> => {
    try {
      const cleanData = cleanDataForFirestore(data);
      const docRef = doc(db, key, id);
      await withRetry(() => setDoc(docRef, cleanData, { merge: true }));
    } catch (error: any) {
      if (error.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.WRITE, `${key}/${id}`);
      }
      console.error(`Cloud Error (saveConfig ${key}):`, error);
    }
  },

  // Método para limpar cache em caso de corrupção grave
  resetConnection: async () => {
    await terminate(db);
    await clearIndexedDbPersistence(db);
    window.location.reload();
  }
};
