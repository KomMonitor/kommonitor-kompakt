import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { App } from './app.component';
import { Auth } from './services/auth/auth.service';

@Component({
  template:
    '<input aria-label="Entwurf" [value]="draft" (input)="draft = $any($event.target).value" />',
})
class DraftPage {
  draft = '';
}

describe('Skip link to main content', () => {
  it.each(['/ansicht/test?jahr=2025#karte', '/redaktion?ansicht=test#entwurf'])(
    'focuses the main content and preserves the route and draft at %s',
    async (url) => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: 'ansicht/:id', component: DraftPage },
            { path: 'redaktion', component: DraftPage },
          ]),
          {
            provide: Auth,
            useValue: {
              accessEpoch: signal(0),
              canEdit: () => true,
              signedIn: () => false,
              logoutFailed: () => false,
              error: () => null,
            },
          },
        ],
      });
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const router = TestBed.inject(Router);
      await router.navigateByUrl(url);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const page = fixture.debugElement.query(By.directive(DraftPage))
        .componentInstance as DraftPage;
      const input = element.querySelector('input')!;
      input.value = 'Ungespeicherter Entwurf';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      const navigations = jest.fn();
      const subscription = router.events.subscribe(navigations);
      const link = element.querySelector<HTMLAnchorElement>('.skip-link')!;
      const main = element.querySelector<HTMLElement>('main#hauptinhalt')!;
      link.focus();
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });

      link.dispatchEvent(click);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(click.defaultPrevented).toBe(true);
      expect(main.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(main);
      expect(router.url).toBe(url);
      expect(navigations).not.toHaveBeenCalled();
      expect(fixture.debugElement.query(By.directive(DraftPage)).componentInstance).toBe(page);
      expect(page.draft).toBe('Ungespeicherter Entwurf');
      expect(input.value).toBe('Ungespeicherter Entwurf');
      subscription.unsubscribe();
    }
  );
});
