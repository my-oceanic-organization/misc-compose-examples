import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { api, SessionExpiredError } from './client.js';
import './style.css';

function App() {
  const [me, setMe] = useState(null);
  const [notes, setNotes] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState(null);

  async function run(action) {
    try {
      await action();
      setError(null);
    } catch (caught) {
      setError(caught);
    }
  }

  const loadNotes = async () => setNotes(await api('/notes'));

  useEffect(() => {
    run(async () => {
      setMe(await api('/me'));
      await loadNotes();
    });
  }, []);

  const addNote = (event) => {
    event.preventDefault();
    run(async () => {
      await api('/notes', { method: 'POST', body: { text } });
      setText('');
      await loadNotes();
    });
  };

  const deleteNote = (id) =>
    run(async () => {
      await api(`/notes/${id}`, { method: 'DELETE' });
      await loadNotes();
    });

  return (
    <main>
      <h1>Team notes</h1>

      {error && (
        <p role="alert">
          {error.message}{' '}
          {error instanceof SessionExpiredError && (
            // fetch cannot follow the login redirect. A full page load can.
            <button onClick={() => window.location.reload()}>Log in again</button>
          )}
        </p>
      )}

      {me && (
        <>
          <p>
            Logged in as <strong>{me.email ?? me.id}</strong>
            {me.isAdmin && ' (admin)'} · <a href="/oauth2/logout">Log out</a>
          </p>
          <form onSubmit={addNote}>
            <input
              aria-label="New note"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={500}
              required
            />
            <button>Add</button>
          </form>
          <ul>
            {notes.map((note) => (
              <li key={note.id}>
                <span>
                  {note.text} <small>{note.author}</small>
                </span>
                {/* Hiding the button is only cosmetic. The API checks the role. */}
                {me.isAdmin && <button onClick={() => deleteNote(note.id)}>Delete</button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
