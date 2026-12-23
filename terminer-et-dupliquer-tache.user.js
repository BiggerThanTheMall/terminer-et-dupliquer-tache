// ==UserScript==
// @name         LTOA - Terminer et Dupliquer Tâche
// @namespace    https://github.com/sheana-ltoa
// @version      2.4
// @description  Prépare la copie d’une tâche client. Vérification du destinataire et clôture manuelle.
// @author       LTOA Assurances
// @match        https://courtage.modulr.fr/*
// @icon         https://courtage.modulr.fr/images/favicons/favicon-32x32.png
// @grant        none
// @updateURL    https://raw.githubusercontent.com/BiggerThanTheMall/terminer-et-dupliquer-tache/main/terminer-et-dupliquer-tache.user.js
// @downloadURL  https://raw.githubusercontent.com/BiggerThanTheMall/terminer-et-dupliquer-tache/main/terminer-et-dupliquer-tache.user.js
// ==/UserScript==

(function () {
    'use strict';

    // Keep an unfinished copy in this tab only. Do not close the source or
    // submit the new task. ModulR must confirm creation before closing it.
    const normalize = value => String(value || '').normalize('NFD')
        .replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
    const unique = (root,selector) => {
        const list = root?.querySelectorAll(selector);
        return list?.length === 1 ? list[0] : null;
    };
    let draft = null;
    let expiry;
    let trigger = null;
    const validId = id => /^[1-9]\d*$/.test(id || '');
    function sourceTask(root) {
        if (!unique(root,'.task_card_footer a[data-status="close"]')) return null;
        const id = root.getAttribute('data-task_id');
        const client = root.getAttribute('data-entity_id');
        if (root.getAttribute('data-entity_class_name') !== 'Client' || !validId(client) || !validId(id)) return null;
        const title = unique(root,'h2.task_card_title')?.textContent.trim();
        const note = unique(root,'.task_card_notes');
        const fields = [...root.querySelectorAll('.task_card_people dt')].filter(el=>normalize(el.textContent)==='assignee a');
        if (!title || fields.length !== 1 || fields[0].nextElementSibling?.tagName !== 'DD') return null;
        const assignee = fields[0].nextElementSibling.textContent.trim();
        if (!assignee || root.querySelectorAll('.task_card_notes').length>1) return null;
        return {id,client,title,assignee,note:(note?.innerText || note?.textContent || '').trim()};
    }

    function clearDraft() {
        clearTimeout(expiry);
        draft = null;
        trigger = null;
        document.querySelectorAll('.ltoa-follow-up').forEach(el => el.remove());
    }
    function button(label) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ui_button';
        b.textContent = label;
        return b;
    }
    function prepare(root) {
        const data = sourceTask(root);
        if (!data || root.querySelector('.ltoa-dupliquer-btn')) return;
        const close = root.querySelector('.task_card_footer a[data-status="close"]');
        const b = button('Préparer une copie');
        b.classList.add('ltoa-dupliquer-btn');
        b.title = 'Reprendre le titre et la note. La tâche d’origine reste ouverte.';
        b.style.cssText = 'max-width:100%;white-space:normal;height:auto;min-height:var(--button-height,33px)';
        close.before(b);
        b.onclick = e => {
            e.preventDefault();
            e.stopPropagation();
            const next = sourceTask(root);
            if (!next || next.id !== data.id || next.client !== data.client) return;
            clearDraft();
            draft = next;
            expiry = setTimeout(clearDraft,180000);
            const feedback = document.createElement('div');
            feedback.className='ltoa-follow-up';
            feedback.setAttribute('role','status');
            feedback.style.cssText = 'font:inherit;padding:10px 14px;background:var(--mdr-color-surface-page,#f5f6f7);color:var(--mdr-color-text,#131f2e);border-radius:var(--mdr-radius-md,8px);margin:8px 0';
            feedback.textContent = 'Copie prête pendant 3 minutes. Fermez la fenêtre avec la croix, puis ouvrez « Ajouter une tâche » sur cette fiche. Vérifiez la nouvelle tâche avant de terminer l’ancienne. ';
            const cancel = button('Abandonner la copie');
            cancel.onclick = clearDraft;
            feedback.append(cancel);
            close.parentElement.before(feedback);
        };
    }

    function intent(link) {
        return link?.id.match(/^task:0:(?:class_name|entity_name):Client:entity_id:([1-9]\d*)(?::|$)/)?.[1] || '';
    }
    function fits(form) {
        if (!draft || trigger !== draft.client || !form?.isConnected) return false;
        const entity = unique(form,'[name="entity_id"]');
        const clientClass = unique(form,'[name="class_name"]');
        const related = unique(form,'select[name="task_related_to_entity"]');
        if (related && related.value !== '0') return false;
        const taskId = unique(form,'[name="task[task_id]"]');
        if (!entity || entity.value !== draft.client || clientClass?.value !== 'Client' ||
            !taskId || (taskId.value && taskId.value !== '0')) return false;
        const url = new URL(location.href);
        if (url.pathname.endsWith('/clients_card.php') && url.searchParams.get('id') !== draft.client) return false;
        return true;
    }

    function offer(form) {
        if (!form || form.querySelector('.ltoa-follow-up')) return;
        const name = unique(form,'#task_name');
        const note = unique(form,'#task_note');
        if (!name || !note || name.closest('[hidden],.hidden') || name.getClientRects().length === 0) return;
        const box = document.createElement('div');
        box.className = 'ltoa-follow-up';
        box.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px;margin-bottom:8px;background:var(--mdr-color-surface-page,#f5f6f7);border-radius:var(--mdr-radius-md,8px)';
        if (!fits(form)) {
            box.setAttribute('role','status');
            box.textContent = 'Copie suspendue. La fiche de destination ou le type de tâche n’a pas pu être vérifié.';
            const abandon = button('Abandonner la copie');
            abandon.onclick = clearDraft;
            box.append(abandon);
            name.before(box);
            return;
        }
        const use = button('Reprendre la tâche n° '+draft.id);
        const cancel = button('Annuler la copie');
        cancel.onclick = clearDraft;
        box.append(use,cancel);
        name.before(box);
        const current = draft;
        use.onclick = () => {
            if (draft !== current || !fits(form) || name.getClientRects().length===0 || note.getClientRects().length===0 || !form.contains(name) || !form.contains(note) ||
                [name,note].some(el=>el.value || el.disabled || el.readOnly || (el.maxLength>0 && (el===name?current.title:current.note).length>el.maxLength))) {
                return alert('Formulaire incomplet ou déjà renseigné. Aucun texte remplacé.');
            }
            // The new UI has separate fields for a person and a recipient list.
            // A displayed name cannot distinguish a list from a user reliably.
            name.value = current.title;
            note.value = current.note;
            for (const el of [name,note]) {
                el.dispatchEvent(new Event('input',{bubbles:true}));
                el.dispatchEvent(new Event('change',{bubbles:true}));
            }
            const reminder = document.createElement('p');
            reminder.setAttribute('role','status');
            reminder.textContent = 'Vérifiez l’échéance et choisissez le destinataire. Affectation d’origine — '+current.assignee+'. La tâche d’origine reste ouverte.';
            name.before(reminder);
            clearDraft();
        };
    }

    document.addEventListener('click', e => {
        if (!draft) return;
        const link = e.target.closest?.('a.task_manage');
        if (!link) return;
        if (intent(link) !== draft.client) return clearDraft();
        trigger = draft.client;
    },true);
    function refresh() {
        const source = unique(document,'#task_container[data-task_id]');
        if (source) prepare(source);
        if (draft && trigger) offer(unique(document,'#pop_up #task_name')?.closest('form'));
    }
    new MutationObserver(refresh).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden']});
    refresh();
})();
