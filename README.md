# Smart Study Partner — Phase 3: Daily Study Tasks

This update is additive: it preserves the existing Phase 2 dashboard, all 12 timetable activities, activity timer, Start/WhatsApp/Complete flow, parent verification, and the saved WhatsApp number workflow.

## New Phase 3 features
- Every existing child timetable card now includes **आज क्या पढ़ना है?** / **आज का काम देखें**.
- Parent Dashboard timetable rows include **Assign work** / **Edit work** controls.
- Parent can assign a date-specific task to a particular timetable box with a topic, instructions, and optional learning link.
- A Parent task takes priority over the automatic task for that exact date and timetable box only.
- Removing a Parent task releases that slot back to the automatic-plan source.
- Task data is stored in browser `localStorage` under `ssp_study_tasks_v1`.
- The service-worker cache was advanced to v3 so updated files can load.

## Important automatic-planner status
The automatic planner is **not yet generating real tasks**. It must not invent chapters or topics. The Class 4 syllabus, chapter/topic database, topic sequence, and revision rules still need to be prepared. Until then, if no Parent task exists, the child sees a clear message that the automatic plan will appear after the syllabus database is ready. The Parent-priority override data model is already in place for that future automatic plan.

## Existing WhatsApp workflow remains
1. Parent saves a WhatsApp number.
2. Child starts an activity.
3. Child taps **Send Photo on WhatsApp**; WhatsApp opens with prefilled text.
4. Child manually attaches and sends the photo.
5. Child returns and taps **Complete**.
6. Parent chooses **Verify** or **Needs correction**.

The app records the WhatsApp button click, not whether a photo/message was actually sent. Photos are not uploaded or stored by this app.

## Limitations
- This remains a browser prototype using `localStorage`; Parent and Child views share data only in the same browser profile. Different phones do not sync until Firebase Authentication and Firestore are integrated.
- Parent-assigned tasks are stored locally in the current browser.
- The existing timetable times and all 12 activities were left unchanged in this phase. The proposed one-hour outdoor-games timetable has not been applied because it still needs final approval.
- QR linking remains a demo preview, not real secure device pairing.

## Run locally
Extract the ZIP and open `index.html`. For PWA/service-worker testing, serve the folder over HTTPS or localhost.

## PWA installation
- The app includes a web app manifest, 192px/512px app icons, a maskable icon, and a registered service worker.
- Deploy the folder to an HTTPS site (GitHub Pages provides HTTPS), then open the site in Chrome on Android.
- In Chrome, use the browser menu and choose **Install app** or **Add to Home screen** (the wording can vary by Chrome version).
- The service worker caches the app shell so the interface can open offline after the first successful online visit. Firebase/cloud features will still require an internet connection once they are integrated.
- This PWA update does not add Firebase or change the current localStorage data model. Parent/Child data on separate devices will not sync until Firebase is implemented.
