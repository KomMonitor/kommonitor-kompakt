import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `<section role="alert">
    <h1>Diese Seite ist nicht verfügbar</h1>
    <p>Die aufgerufene Adresse gehört zu keiner Seite dieser Anwendung.</p>
    <p><a routerLink="/">Zur Übersicht aller Themenansichten</a></p>
  </section>`,
})
export class NotFound {}
