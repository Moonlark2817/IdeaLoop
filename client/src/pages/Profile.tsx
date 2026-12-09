
import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { request, tokenKey, safeUrl } from "../api";
import { useAuth } from "../auth";
import type { User } from "../types";

const LEVELS = ["Beginner", "Intermediate", "Advanced", "Expert"] as const;

interface Skill {
  id: number;
  name: string;
  category: string | null;
  proficiency_level: string | null;
  is_open_to_teach: boolean;
}

interface CatalogSkill {
  id: number;
  name: string;
  category: string;
}

type PublicUser = Omit<User, "email"> & { email?: string };

export function MyProfile() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="page-container">
        <p role="status">Loading...</p>
      </main>
    );
  }

  return user ? (
    <Navigate to={`/users/${user.id}`} replace />
  ) : (
    <Navigate to="/login" state={{ from: "/profile" }} replace />
  );
}

export default function Profile() {
  const { id } = useParams<{ id: string }>();
  const auth = useAuth();
  const isOwner = auth.user !== null && String(auth.user.id) === id;

  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [skills, setSkills] = useState<Skill[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [skillDraft, setSkillDraft] = useState<Skill[]>([]);
  const [catalog, setCatalog] = useState<CatalogSkill[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [newSkillId, setNewSkillId] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);

  const [requestMessage, setRequestMessage] = useState("");
  const [requestFeedback, setRequestFeedback] = useState("");
  const [sendingSkill, setSendingSkill] = useState<number | null>(null);

  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillCategory, setNewSkillCategory] = useState("General");

  useEffect(() => {
    if (!id) return;

    let cancelled = false;

    setLoading(true);
    setError("");
    setEditing(false);

    Promise.all([
      request<{ user: PublicUser }>(`/users/${id}`),
      request<{ skills: Skill[] }>(`/users/${id}/skills`)
    ])
      .then(([userData, skillData]) => {
        if (cancelled) return;

        setProfile(userData.user);
        setSkills(skillData.skills);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load profile."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  function startEditing() {
    if (!profile) return;

    setBio(profile.bio ?? "");
    setAvatarUrl(profile.avatar_url ?? "");
    setSkillDraft(skills.map((skill) => ({ ...skill })));
    setSaveError("");
    setSaved(false);
    setNewSkillId("");
    setCatalogError("");
    setEditing(true);

    // Load the skill catalog so the owner can add new skills.
    request<{ skills: CatalogSkill[] }>("/skills")
      .then((data) => setCatalog(data.skills))
      .catch((err) =>
        setCatalogError(
          err instanceof Error
            ? err.message
            : "Unable to load skills."
        )
      );
  }

  function updateSkill(skillId: number, changes: Partial<Skill>) {
    setSkillDraft((draft) =>
      draft.map((skill) =>
        skill.id === skillId ? { ...skill, ...changes } : skill
      )
    );
  }

  function removeSkill(skillId: number) {
    setSkillDraft((draft) =>
      draft.filter((skill) => skill.id !== skillId)
    );
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();

    if (!profile || saving || !isOwner) return;

    setSaveError("");

    if (bio.trim().length > 2000) {
      setSaveError("Your bio cannot exceed 2000 characters.");
      return;
    }

    if (avatarUrl.trim() && !safeUrl(avatarUrl.trim())) {
      setSaveError(
        "Use an HTTP(S) avatar URL without credentials, at most 512 characters."
      );
      return;
    }

    setSaving(true);

    try {
      // Empty fields clear the value on the backend.
      const userData = await request<{ user: User }>(
        `/users/${profile.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            bio: bio.trim() || null,
            avatar_url: avatarUrl.trim() || null
          })
        }
      );

      const skillData = await request<{ skills: Skill[] }>(
        `/users/${profile.id}/skills`,
        {
          method: "PUT",
          body: JSON.stringify({
            skills: skillDraft.map((skill) => ({
              skill_id: skill.id,
              proficiency_level: skill.proficiency_level,
              is_open_to_teach: skill.is_open_to_teach
            }))
          })
        }
      );

      setProfile(userData.user);
      setSkills(skillData.skills);

      // Keep the logged-in user (shown in the navbar) in sync.
      const token = sessionStorage.getItem(tokenKey);
      if (token) auth.accept(userData.user, token);

      setEditing(false);
      setSaved(true);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Unable to save profile."
      );
    } finally {
      setSaving(false);
    }
  }

  async function sendLearningRequest(skillId: number) {
    if (!profile || sendingSkill !== null || isOwner) return;

    setRequestFeedback("");

    if (!auth.user) {
      setRequestFeedback(
        "Please sign in to send a learning request."
      );
      return;
    }

    if (requestMessage.trim().length > 2000) {
      setRequestFeedback(
        "Your message cannot exceed 2000 characters."
      );
      return;
    }

    setSendingSkill(skillId);

    try {
      await request("/learning-requests", {
        method: "POST",
        body: JSON.stringify({
          creator_id: profile.id,
          skill_id: skillId,
          message: requestMessage.trim()
        })
      });

      setRequestFeedback("Learning request sent successfully!");
      setRequestMessage("");
    } catch (err) {
      setRequestFeedback(
        err instanceof Error
          ? err.message
          : "Unable to send request."
      );
    } finally {
      setSendingSkill(null);
    }
  }

  // Add an existing skill from the catalog to the profile draft.
  function addExistingSkill() {
    if (!newSkillId || saving || !isOwner) return;

    setSaveError("");

    const skill = catalog.find(
      (item) => item.id === Number(newSkillId)
    );

    if (!skill) {
      setSaveError("Please select a valid skill.");
      return;
    }

    if (skillDraft.some((item) => item.id === skill.id)) {
      setSaveError("You already have this skill on your profile.");
      return;
    }

    setSkillDraft((current) => [
      ...current,
      {
        ...skill,
        proficiency_level: null,
        is_open_to_teach: false
      }
    ]);

    setNewSkillId("");
  }

  // Create a custom skill and add it to the profile draft.
  async function addSkill() {
    const name = newSkillName.trim();

    if (!name) {
      setSaveError("Enter a skill name.");
      return;
    }

    setSaveError("");

    try {
      const result = await request<{ skill: CatalogSkill }>(
        "/users/skills/catalog",
        {
          method: "POST",
          body: JSON.stringify({
            name,
            category: newSkillCategory.trim() || "General"
          })
        }
      );

      const skill = result.skill;

      if (skillDraft.some((existing) => existing.id === skill.id)) {
        setSaveError("You already have this skill on your profile.");
        return;
      }

      setSkillDraft((current) => [
        ...current,
        {
          ...skill,
          proficiency_level: null,
          is_open_to_teach: false
        }
      ]);

      setCatalog((current) =>
        current.some((existing) => existing.id === skill.id)
          ? current
          : [...current, skill]
      );

      setNewSkillName("");
      setNewSkillCategory("General");
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Unable to add skill."
      );
    }
  }

  if (loading) {
    return <main role="status">Loading profile...</main>;
  }

  if (error || !profile) {
    return (
      <main className="page-container">
        <h1>Profile not found</h1>
        <p role="alert">
          {error || "This user does not exist."}
        </p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

  return (
    <main className="page-container form-page">
      <section className="details-card">
        <h1>{profile.username}</h1>

        {profile.avatar_url && (
          <img
            src={profile.avatar_url}
            alt={`${profile.username}'s avatar`}
            width={120}
            height={120}
          />
        )}

        {saved && <p role="status">Profile saved.</p>}

        {!editing ? (
          <>
            <h2>Bio</h2>
            <p>{profile.bio || "No bio yet."}</p>

            <h2>Skills</h2>

            {skills.length === 0 ? (
              <p>No skills listed yet.</p>
            ) : (
              <ul>
                {skills.map((skill) => (
                  <li key={skill.id}>
                    {skill.name}
                    {skill.category && ` (${skill.category})`}
                    {skill.proficiency_level &&
                      ` - ${skill.proficiency_level}`}
                    {skill.is_open_to_teach && " - Open to teach"}

                    {!isOwner && skill.is_open_to_teach && (
                      <button
                        type="button"
                        disabled={sendingSkill !== null}
                        onClick={() => sendLearningRequest(skill.id)}
                      >
                        {sendingSkill === skill.id
                          ? "Sending..."
                          : "Request to Learn"}
                      </button>
                    )}

                    {!isOwner &&
                      skills.some((skill) => skill.is_open_to_teach) && (
                        <div>
                          <label htmlFor="learningMessage">
                            Message to potential teacher
                          </label>

                          <textarea
                            id="learningMessage"
                            maxLength={2000}
                            value={requestMessage}
                            onChange={(event) =>
                              setRequestMessage(event.target.value)
                            }
                            placeholder="Explain what you would like to learn..."
                          />

                          {requestFeedback && (
                            <p role="status">{requestFeedback}</p>
                          )}
                        </div>
                      )}
                  </li>
                ))}
              </ul>
            )}

            {isOwner && (
              <p>
                <button
                  type="button"
                  className="primary-button"
                  onClick={startEditing}
                >
                  Edit profile
                </button>{" "}

                <Link to="/saved" className="text-link">
                  Saved projects
                </Link>
              </p>
            )}
          </>
        ) : (
          <form onSubmit={handleSave}>
            <div>
              <label htmlFor="bio">Bio</label>

              <textarea
                id="bio"
                rows={4}
                maxLength={2000}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="avatarUrl">Avatar URL</label>

              <input
                id="avatarUrl"
                type="url"
                maxLength={512}
                placeholder="https://..."
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
              />
            </div>

            <h2>Skills</h2>

            <div className="add-skill-section">
              <h3>Add a Skill</h3>

              <label htmlFor="newSkillName">Skill Name</label>

              <input
                id="newSkillName"
                type="text"
                maxLength={50}
                placeholder="Example: Python"
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
              />

              <label htmlFor="newSkillCategory">Category</label>

              <input
                id="newSkillCategory"
                type="text"
                maxLength={50}
                placeholder="Example: Programming"
                value={newSkillCategory}
                onChange={(e) => setNewSkillCategory(e.target.value)}
              />

              <button
                type="button"
                onClick={addSkill}
                disabled={!newSkillName.trim() || saving}
              >
                Add Skill
              </button>
            </div>

            {skillDraft.length === 0 ? (
              <p>No skills listed.</p>
            ) : (
              <ul>
                {skillDraft.map((skill) => (
                  <li key={skill.id}>
                    {skill.name}{" "}

                    <label>
                      Level{" "}

                      <select
                        value={skill.proficiency_level ?? ""}
                        onChange={(e) =>
                          updateSkill(skill.id, {
                            proficiency_level: e.target.value || null
                          })
                        }
                      >
                        <option value="">Not set</option>

                        {LEVELS.map((level) => (
                          <option key={level} value={level}>
                            {level}
                          </option>
                        ))}
                      </select>
                    </label>{" "}

                    <label>
                      <input
                        type="checkbox"
                        checked={skill.is_open_to_teach}
                        onChange={(e) =>
                          updateSkill(skill.id, {
                            is_open_to_teach: e.target.checked
                          })
                        }
                      />{" "}
                      Open to teach
                    </label>{" "}

                    <button
                      type="button"
                      onClick={() => removeSkill(skill.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div>
              <label htmlFor="newSkill">Add a skill</label>

              {catalogError ? (
                <p role="alert">{catalogError}</p>
              ) : (
                <>
                  <select
                    id="newSkill"
                    value={newSkillId}
                    onChange={(e) => setNewSkillId(e.target.value)}
                  >
                    <option value="">Choose a skill</option>

                    {catalog
                      .filter(
                        (item) =>
                          !skillDraft.some(
                            (skill) => skill.id === item.id
                          )
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                          {item.category
                            ? ` (${item.category})`
                            : ""}
                        </option>
                      ))}
                  </select>{" "}

                  <button
                    type="button"
                    onClick={addExistingSkill}
                    disabled={!newSkillId || saving}
                  >
                    Add
                  </button>
                </>
              )}
            </div>

            {saveError && <p role="alert">{saveError}</p>}

            <button
              type="submit"
              className="primary-button"
              disabled={saving}
            >
              {saving ? "Saving..." : "Save"}
            </button>{" "}

            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={saving}
            >
              Cancel
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
