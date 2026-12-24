import { Component } from "@angular/core";

@Component({
  selector: "mt-credit",
  template: `por <span>Luís Felipe Romão Bernardo Siqueira</span>`,
  styles: `
    :host {
      display: block;
      color: #b3c9d8;
      font-size: 12px;
      line-height: 1.4;
      font-weight: 500;
      text-wrap: balance;
    }
    span {
      color: #9cebd9;
      font-weight: 650;
    }
  `,
})
export class Credit {}
