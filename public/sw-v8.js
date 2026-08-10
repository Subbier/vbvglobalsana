// Separater Kill-Pfad — alte Service Worker haben diese URL nie gecacht.
// Wird von login/app einmalig registriert, um hängende Worker zu sprengen.
importScripts("/sw.js");
