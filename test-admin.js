import admin from 'firebase-admin';

async function test() {
  try {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId: 'gen-lang-client-0333380237'
    });
    const list = await admin.auth().listUsers(1);
    console.log("Success:", list.users.length);
  } catch (e) {
    console.error("Error:", e);
  }
}
test();
